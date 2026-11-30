// font2 product code: two text layers multiplied together (mix-blend-mode:multiply).
//   layer Y ("luma"): 1 char = a bw x bh patch of grey cells (K-entry codebook), blurred sigmaY cells
//   layer T ("tint"): 1 char = one colour cell from a K-entry tint palette (max channel 255), on a coarse grid of
//                     Wt = ceil(Ws / div) cells per row, blurred sigmaT tint cells
// Model: render(p) = Y(p) * T(p) per channel in sRGB-encoded space; both layers edge-renormalised (alpha-key).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basis1d, oklab, oklabToSrgb } from "../wildcards/sandbox.mjs";
import { kmeansVec } from "../wildcards/sym.mjs";
import { trainTargets } from "./codec.mjs";

export function productGrid(t, N, { bw = 3, bh = 2, sigmaY = 0.85, sigmaT = 0.6, div = 2 } = {}) {
	const aspect = t.renderW / t.renderH;
	const Ws = Math.max(1, Math.round(Math.sqrt((N * aspect * bh) / bw)));
	const W = Ws * bw, rowsExact = W / aspect, Hs = Math.ceil((rowsExact - 0.05) / bh), H = Hs * bh;
	const Wt = Math.ceil(Ws / div), tRows = Wt / aspect, Ht = Math.max(1, Math.ceil(tRows - 0.05));
	return { Ws, Hs, W, H, bw, bh, Wt, Ht, rowsExact, tRows,
		bx: basis1d(W, W, t.w, sigmaY), by: basis1d(H, rowsExact, t.h, sigmaY),
		tx: basis1d(Wt, Wt, t.w, sigmaT), ty: basis1d(Ht, tRows, t.h, sigmaT) };
}
const range = (basis, len, eps = 2e-3) => basis.map((b) => { let lo = 0, hi = len - 1; while (lo < len && b[lo] < eps) lo++; while (hi >= 0 && b[hi] < eps) hi--; return [lo, hi]; });

/** Initial factorisation of a target: tint cells = normalised blur-weighted mean colour; Y cells = LS scalar against the tint field. */
export function factorise(g, t) {
	const P = t.w * t.h;
	const tint = new Float32Array(g.Wt * g.Ht * 3);
	for (let j = 0; j < g.Ht; j++) for (let i = 0; i < g.Wt; i++) {
		let r = 0, gg = 0, b = 0, n = 0;
		for (let y = 0; y < t.h; y++) { const wy = g.ty[j][y]; if (wy < 1e-3) continue; for (let x = 0; x < t.w; x++) { const w = wy * g.tx[i][x]; const p = (y * t.w + x) * 3; r += w * t.rgb[p]; gg += w * t.rgb[p + 1]; b += w * t.rgb[p + 2]; n += w; } }
		const m = Math.max(r, gg, b, 1e-6);
		const c = (j * g.Wt + i) * 3;
		// keep a floor so that near-black regions do not get an arbitrary hue
		tint[c] = (r + 0.02 * n) / (m + 0.02 * n); tint[c + 1] = (gg + 0.02 * n) / (m + 0.02 * n); tint[c + 2] = (b + 0.02 * n) / (m + 0.02 * n);
	}
	const T = new Float32Array(P * 3);
	for (let j = 0; j < g.Ht; j++) for (let i = 0; i < g.Wt; i++) { const c = (j * g.Wt + i) * 3; for (let y = 0; y < t.h; y++) { const wy = g.ty[j][y]; if (wy < 1e-4) continue; for (let x = 0; x < t.w; x++) { const w = wy * g.tx[i][x]; const p = (y * t.w + x) * 3; T[p] += w * tint[c]; T[p + 1] += w * tint[c + 1]; T[p + 2] += w * tint[c + 2]; } } }
	const ycell = new Float32Array(g.W * g.H);
	const rx = range(g.bx, t.w), ry = range(g.by, t.h);
	for (let j = 0; j < g.H; j++) for (let i = 0; i < g.W; i++) {
		let num = 0, den = 0;
		for (let y = ry[j][0]; y <= ry[j][1]; y++) { const wy = g.by[j][y]; for (let x = rx[i][0]; x <= rx[i][1]; x++) { const w = wy * g.bx[i][x]; const p = (y * t.w + x) * 3; num += w * (t.rgb[p] * T[p] + t.rgb[p + 1] * T[p + 1] + t.rgb[p + 2] * T[p + 2]); den += w * (T[p] * T[p] + T[p + 1] * T[p + 1] + T[p + 2] * T[p + 2]); } }
		ycell[j * g.W + i] = den > 1e-9 ? Math.min(1, Math.max(0, num / den)) : 0.5;
	}
	return { tint, ycell };
}
export function yVectors(g, ycell) {
	const vecs = [];
	for (let sj = 0; sj < g.Hs; sj++) for (let si = 0; si < g.Ws; si++) { const v = new Float32Array(g.bw * g.bh); for (let b = 0; b < g.bh; b++) for (let a = 0; a < g.bw; a++) v[b * g.bw + a] = ycell[(sj * g.bh + b) * g.W + si * g.bw + a]; vecs.push(v); }
	return vecs;
}
/** Trains { ybook: [K][cells] 0..255 greys, tints: [K][3] 0..255 } (cached). */
export async function trainProduct({ bw = 3, bh = 2, Ns = [12, 24, 48, 96, 192], sigmaY = 0.85, sigmaT = 0.6, div = 2, K = 90, limit = 700 }) {
	const file = new URL(`./cache/product-${bw}x${bh}-N${Ns.join("_")}-y${sigmaY}-t${sigmaT}-d${div}-K${K}.json`, import.meta.url);
	if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
	const yv = [], tv = [];
	for (const N of Ns) for (const t of await trainTargets(limit)) {
		const g = productGrid(t, N, { bw, bh, sigmaY, sigmaT, div });
		const f = factorise(g, t);
		yv.push(...yVectors(g, f.ycell));
		for (let c = 0; c < g.Wt * g.Ht; c++) { const o = new Float32Array(3); oklab(f.tint[c * 3], f.tint[c * 3 + 1], f.tint[c * 3 + 2], o, 0); tv.push(o); }
	}
	const ybook = kmeansVec(yv, K, 25, 5).map((v) => [...v].map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255))).sort((a, b) => a.reduce((p, c) => p + c, 0) - b.reduce((p, c) => p + c, 0));
	const tints = kmeansVec(tv, K, 30, 9).map((v) => { const c = oklabToSrgb(v[0], v[1], v[2]); const m = Math.max(...c, 1e-6); return c.map((x) => Math.round((x / m) * 255)); }).sort((a, b) => a[0] - b[0]);
	const out = { ybook, tints };
	writeFileSync(file, JSON.stringify(out));
	return out;
}
const nearestVec = (book, v) => { let b = 0, bd = Infinity; for (let k = 0; k < book.length; k++) { let d = 0; for (let i = 0; i < v.length; i++) d += (book[k][i] - v[i]) ** 2; if (d < bd) { bd = d; b = k; } } return b; };

/** Alternating ICM on the true dE metric. ybook/tints as floats 0..1. Returns { yi, ti, dE, g }. */
export function encodeProduct(t, N, { ybook, tints }, opts = {}) {
	const g = productGrid(t, N, opts);
	const P = t.w * t.h, nSub = g.bw * g.bh;
	const f = factorise(g, t);
	const yi = yVectors(g, f.ycell).map((v) => nearestVec(ybook, v));
	const ti = [];
	for (let c = 0; c < g.Wt * g.Ht; c++) ti.push(nearestVec(tints, [f.tint[c * 3], f.tint[c * 3 + 1], f.tint[c * 3 + 2]]));
	const Y = new Float32Array(P), T = new Float32Array(P * 3);
	const rx = range(g.bx, t.w), ry = range(g.by, t.h), rtx = range(g.tx, t.w, 1e-3), rty = range(g.ty, t.h, 1e-3);
	const yreg = [];
	for (let sj = 0; sj < g.Hs; sj++) for (let si = 0; si < g.Ws; si++) {
		const ps = [], ws = [];
		const x0 = rx[si * g.bw][0], x1 = rx[si * g.bw + g.bw - 1][1], y0 = ry[sj * g.bh][0], y1 = ry[sj * g.bh + g.bh - 1][1];
		for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
			const w = new Float32Array(nSub); let tot = 0;
			for (let b = 0; b < g.bh; b++) for (let a = 0; a < g.bw; a++) { const v = g.by[sj * g.bh + b][y] * g.bx[si * g.bw + a][x]; w[b * g.bw + a] = v; tot += v; }
			if (tot > 2e-3) { ps.push(y * t.w + x); ws.push(w); }
		}
		yreg.push({ ps, ws });
		const e = ybook[yi[sj * g.Ws + si]];
		for (let n = 0; n < ps.length; n++) for (let q = 0; q < nSub; q++) Y[ps[n]] += ws[n][q] * e[q];
	}
	const treg = [];
	for (let j = 0; j < g.Ht; j++) for (let i = 0; i < g.Wt; i++) {
		const ps = [], ws = [];
		for (let y = rty[j][0]; y <= rty[j][1]; y++) for (let x = rtx[i][0]; x <= rtx[i][1]; x++) { const w = g.ty[j][y] * g.tx[i][x]; if (w > 1e-3) { ps.push(y * t.w + x); ws.push(w); } }
		treg.push({ ps, ws });
		const c = tints[ti[j * g.Wt + i]];
		for (let n = 0; n < ps.length; n++) { const p = ps[n] * 3; T[p] += ws[n] * c[0]; T[p + 1] += ws[n] * c[1]; T[p + 2] += ws[n] * c[2]; }
	}
	const o = new Float32Array(3);
	const err1 = (p, y, tr, tg, tb) => { oklab(y * tr, y * tg, y * tb, o, 0); return Math.hypot(o[0] - t.lab[p * 3], o[1] - t.lab[p * 3 + 1], o[2] - t.lab[p * 3 + 2]); };
	const dq = new Float32Array(nSub);
	for (let sweep = 0; sweep < (opts.sweeps ?? 6); sweep++) {
		let changed = 0;
		for (let c = 0; c < treg.length; c++) {
			const { ps, ws } = treg[c]; const old = tints[ti[c]];
			let best = ti[c], bestErr = Infinity;
			for (let k = 0; k < tints.length; k++) {
				const e = tints[k]; const dr = e[0] - old[0], dg = e[1] - old[1], db = e[2] - old[2];
				let err = 0;
				for (let n = 0; n < ps.length; n++) { const p = ps[n]; err += err1(p, Y[p], T[p * 3] + ws[n] * dr, T[p * 3 + 1] + ws[n] * dg, T[p * 3 + 2] + ws[n] * db); if (err >= bestErr) break; }
				if (err < bestErr) { bestErr = err; best = k; }
			}
			if (best !== ti[c]) { const e = tints[best]; for (let n = 0; n < ps.length; n++) { const p = ps[n] * 3; T[p] += ws[n] * (e[0] - old[0]); T[p + 1] += ws[n] * (e[1] - old[1]); T[p + 2] += ws[n] * (e[2] - old[2]); } ti[c] = best; changed++; }
		}
		for (let s = 0; s < yreg.length; s++) {
			const { ps, ws } = yreg[s]; const old = ybook[yi[s]];
			let best = yi[s], bestErr = Infinity;
			for (let k = 0; k < ybook.length; k++) {
				const e = ybook[k];
				for (let q = 0; q < nSub; q++) dq[q] = e[q] - old[q];
				let err = 0;
				for (let n = 0; n < ps.length; n++) { const p = ps[n]; let y = Y[p]; const w = ws[n]; for (let q = 0; q < nSub; q++) y += w[q] * dq[q]; err += err1(p, y, T[p * 3], T[p * 3 + 1], T[p * 3 + 2]); if (err >= bestErr) break; }
				if (err < bestErr) { bestErr = err; best = k; }
			}
			if (best !== yi[s]) { const e = ybook[best]; for (let n = 0; n < ps.length; n++) { const w = ws[n]; let d = 0; for (let q = 0; q < nSub; q++) d += w[q] * (e[q] - old[q]); Y[ps[n]] += d; } yi[s] = best; changed++; }
		}
		if (!changed) break;
	}
	let sum = 0;
	for (let p = 0; p < P; p++) sum += err1(p, Y[p], T[p * 3], T[p * 3 + 1], T[p * 3 + 2]);
	return { yi, ti, dE: (sum / P) * 100, g };
}
