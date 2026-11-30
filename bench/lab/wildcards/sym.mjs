// Generalised symbol coder for the font carrier: one character = a bw x bh block of cells whose colours come from a
// trained vector codebook (bw=bh=1 is the plain per-cell palette). ICM encoder on the true dE metric.
import { basis1d, oklab, oklabToSrgb } from "./sandbox.mjs";

export function blockGrid(target, N, bw, bh, s, mode = "renorm") {
	const aspect = target.renderW / target.renderH;
	// symbols across: Ws*bw cells across the width, square cells
	const Ws = Math.max(1, Math.round(Math.sqrt((N * aspect * bh) / bw)));
	const W = Ws * bw;
	const rowsExact = W / aspect;
	const Hs = Math.ceil((rowsExact - 0.05) / bh);
	const H = Hs * bh;
	return { Ws, Hs, W, H, bw, bh, s, rowsExact, bx: basis1d(W, W, target.w, s, 4, mode), by: basis1d(H, rowsExact, target.h, s, 4, mode) };
}

/** Mean colour (sRGB float) of every cell, weighted by the blurred basis. Returns [W*H][3]. */
export function cellMeans(g, t) {
	const out = [];
	for (let j = 0; j < g.H; j++) for (let i = 0; i < g.W; i++) {
		let r = 0, gg = 0, b = 0, n = 0;
		for (let y = 0; y < t.h; y++) { const wy = g.by[j][y]; if (wy < 1e-3) continue; for (let x = 0; x < t.w; x++) { const w = wy * g.bx[i][x]; const p = (y * t.w + x) * 3; r += w * t.rgb[p]; gg += w * t.rgb[p + 1]; b += w * t.rgb[p + 2]; n += w; } }
		out.push(n > 1e-6 ? [r / n, gg / n, b / n] : [0.5, 0.5, 0.5]);
	}
	return out;
}
/** Per symbol, the block's cell means concatenated in Oklab: Float32Array(bw*bh*3). Cells clipped off the image are flagged NaN-free by copying a neighbour. */
export function blockVectors(g, t) {
	const means = cellMeans(g, t);
	const vecs = [];
	for (let sj = 0; sj < g.Hs; sj++) for (let si = 0; si < g.Ws; si++) {
		const v = new Float32Array(g.bw * g.bh * 3);
		for (let b = 0; b < g.bh; b++) for (let a = 0; a < g.bw; a++) {
			const c = means[(sj * g.bh + b) * g.W + si * g.bw + a];
			oklab(c[0], c[1], c[2], v, (b * g.bw + a) * 3);
		}
		vecs.push(v);
	}
	return vecs;
}

export function kmeansVec(vecs, k, iters = 25, seed = 7) {
	let s = seed;
	const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
	const dim = vecs[0].length;
	const d2 = (a, b) => { let t = 0; for (let i = 0; i < dim; i++) t += (a[i] - b[i]) ** 2; return t; };
	const cents = [Float32Array.from(vecs[Math.floor(rnd() * vecs.length)])];
	const dmin = new Float64Array(vecs.length).fill(Infinity);
	while (cents.length < k) {
		const last = cents[cents.length - 1];
		let tot = 0;
		for (let n = 0; n < vecs.length; n++) { const d = d2(vecs[n], last); if (d < dmin[n]) dmin[n] = d; tot += dmin[n]; }
		let r = rnd() * tot, pick = 0;
		for (let n = 0; n < vecs.length; n++) { r -= dmin[n]; if (r <= 0) { pick = n; break; } }
		cents.push(Float32Array.from(vecs[pick]));
	}
	const assign = new Int32Array(vecs.length);
	for (let it = 0; it < iters; it++) {
		for (let n = 0; n < vecs.length; n++) { let b = 0, bd = Infinity; for (let c = 0; c < k; c++) { const d = d2(vecs[n], cents[c]); if (d < bd) { bd = d; b = c; } } assign[n] = b; }
		const sum = Array.from({ length: k }, () => new Float64Array(dim + 1));
		for (let n = 0; n < vecs.length; n++) { const a = sum[assign[n]]; for (let i = 0; i < dim; i++) a[i] += vecs[n][i]; a[dim]++; }
		for (let c = 0; c < k; c++) if (sum[c][dim]) for (let i = 0; i < dim; i++) cents[c][i] = sum[c][i] / sum[c][dim];
	}
	return cents;
}
/** Codebook in Oklab vectors -> entries of sub-cell sRGB colours quantised to 8 bit: [k][sub][3] floats. */
export function codebookRgb(cents) {
	return cents.map((v) => { const e = []; for (let i = 0; i < v.length; i += 3) e.push(oklabToSrgb(v[i], v[i + 1], v[i + 2]).map((x) => Math.round(x * 255) / 255)); return e; })
		.sort((a, b) => a.flat().reduce((p, c) => p + c, 0) - b.flat().reduce((p, c) => p + c, 0));
}
export function nearestEntry(book, vec) {
	const o = new Float32Array(3);
	let best = 0, bd = Infinity;
	for (let k = 0; k < book.length; k++) {
		let d = 0;
		for (let sI = 0; sI < book[k].length; sI++) { const c = book[k][sI]; oklab(c[0], c[1], c[2], o, 0); d += (o[0] - vec[sI * 3]) ** 2 + (o[1] - vec[sI * 3 + 1]) ** 2 + (o[2] - vec[sI * 3 + 2]) ** 2; }
		if (d < bd) { bd = d; best = k; }
	}
	return best;
}

/** ICM over symbols. Returns { idx, render, dE }. `post(r,g,b,out)` optionally maps the linear model output before scoring. */
export function icmSym(g, t, book, init, { sweeps = 8, near } = {}) {
	const nSym = g.Ws * g.Hs, nSub = g.bw * g.bh, P = t.w * t.h;
	const idx = init.slice();
	const cur = new Float32Array(P * 3);
	const regs = [];
	for (let sj = 0; sj < g.Hs; sj++) for (let si = 0; si < g.Ws; si++) {
		const ps = [], ws = [];
		for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
			const w = new Float32Array(nSub);
			let tot = 0;
			for (let b = 0; b < g.bh; b++) for (let a = 0; a < g.bw; a++) { const v = g.by[sj * g.bh + b][y] * g.bx[si * g.bw + a][x]; w[b * g.bw + a] = v; tot += v; }
			if (tot > 2e-3) { ps.push(y * t.w + x); ws.push(w); }
		}
		regs.push({ ps, ws });
	}
	for (let sI = 0; sI < nSym; sI++) { const { ps, ws } = regs[sI]; const e = book[idx[sI]]; for (let n = 0; n < ps.length; n++) for (let q = 0; q < nSub; q++) { const p = ps[n] * 3, w = ws[n][q]; cur[p] += w * e[q][0]; cur[p + 1] += w * e[q][1]; cur[p + 2] += w * e[q][2]; } }
	const o = new Float32Array(3);
	const dr = new Float32Array(nSub), dg = new Float32Array(nSub), db = new Float32Array(nSub);
	for (let sweep = 0; sweep < sweeps; sweep++) {
		let changed = 0;
		for (let sI = 0; sI < nSym; sI++) {
			const { ps, ws } = regs[sI];
			const old = book[idx[sI]];
			let best = idx[sI], bestErr = Infinity;
			const list = near ? near[idx[sI]] : null;
			const count = list ? list.length : book.length;
			for (let c = 0; c < count; c++) {
				const k = list ? list[c] : c;
				const e = book[k];
				for (let q = 0; q < nSub; q++) { dr[q] = e[q][0] - old[q][0]; dg[q] = e[q][1] - old[q][1]; db[q] = e[q][2] - old[q][2]; }
				let err = 0;
				for (let n = 0; n < ps.length; n++) {
					const p = ps[n] * 3, w = ws[n];
					let r = cur[p], gg = cur[p + 1], b = cur[p + 2];
					for (let q = 0; q < nSub; q++) { r += w[q] * dr[q]; gg += w[q] * dg[q]; b += w[q] * db[q]; }
					oklab(r, gg, b, o, 0);
					err += Math.hypot(o[0] - t.lab[p], o[1] - t.lab[p + 1], o[2] - t.lab[p + 2]);
					if (err >= bestErr) break;
				}
				if (err < bestErr) { bestErr = err; best = k; }
			}
			if (best !== idx[sI]) {
				const e = book[best];
				for (let n = 0; n < ps.length; n++) { const p = ps[n] * 3, w = ws[n]; for (let q = 0; q < nSub; q++) { cur[p] += w[q] * (e[q][0] - old[q][0]); cur[p + 1] += w[q] * (e[q][1] - old[q][1]); cur[p + 2] += w[q] * (e[q][2] - old[q][2]); } }
				idx[sI] = best; changed++;
			}
		}
		if (!changed) break;
	}
	let sum = 0;
	for (let p = 0; p < P; p++) { oklab(cur[p * 3], cur[p * 3 + 1], cur[p * 3 + 2], o, 0); sum += Math.hypot(o[0] - t.lab[p * 3], o[1] - t.lab[p * 3 + 1], o[2] - t.lab[p * 3 + 2]); }
	return { idx, render: cur, dE: (sum / P) * 100, regs };
}
