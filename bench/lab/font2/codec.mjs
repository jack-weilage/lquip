// font2 codec helpers: cached targets, block-codebook training (cell means or least-squares through the blur),
// palette quantisation, model evaluation on the corpus. Builds on bench/lab/wildcards/{sandbox,sym}.mjs (read-only).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { listCorpus, listTrain, loadTarget, oklab, oklabToSrgb } from "../wildcards/sandbox.mjs";
import { blockGrid, blockVectors, icmSym, kmeansVec, nearestEntry } from "../wildcards/sym.mjs";
export { blockGrid, blockVectors, icmSym, nearestEntry, loadTarget, oklab, oklabToSrgb };

const CACHE = new URL("./cache/", import.meta.url);
let _train, _corpus;
export async function trainTargets(limit = 700) { if (!_train) { _train = []; for (const t of await listTrain(limit)) _train.push(await loadTarget(t.path)); } return _train; }
export async function corpusTargets() { if (!_corpus) { _corpus = []; for (const c of await listCorpus()) _corpus.push({ ...c, t: await loadTarget(c.path) }); } return _corpus; }

/** Cell colours that best reproduce the target through the blur (ridge-regularised least squares in sRGB), as block vectors in Oklab. */
export function blockVectorsLS(g, t, lambda = 0.02, iters = 30) {
	// start from blur-weighted cell means, then Jacobi/Landweber iterations on the separable forward model
	const nC = g.W * g.H, P = t.w * t.h;
	const cells = new Float32Array(nC * 3);
	const means = blockMeansRaw(g, t);
	cells.set(means);
	const range = (basis, len, eps) => basis.map((b) => { let lo = 0, hi = len - 1; while (lo < len && b[lo] < eps) lo++; while (hi >= 0 && b[hi] < eps) hi--; return [lo, hi]; });
	const rx = range(g.bx, t.w, 3e-3), ry = range(g.by, t.h, 3e-3);
	const render = new Float32Array(P * 3);
	const mass = new Float32Array(nC);
	for (let j = 0; j < g.H; j++) for (let i = 0; i < g.W; i++) { let sx = 0, sy = 0; for (let x = rx[i][0]; x <= rx[i][1]; x++) sx += g.bx[i][x]; for (let y = ry[j][0]; y <= ry[j][1]; y++) sy += g.by[j][y]; mass[j * g.W + i] = sx * sy; }
	for (let it = 0; it < iters; it++) {
		render.fill(0);
		for (let j = 0; j < g.H; j++) for (let y = ry[j][0]; y <= ry[j][1]; y++) { const wy = g.by[j][y]; for (let i = 0; i < g.W; i++) { const c = (j * g.W + i) * 3; for (let x = rx[i][0]; x <= rx[i][1]; x++) { const w = wy * g.bx[i][x]; const p = (y * t.w + x) * 3; render[p] += w * cells[c]; render[p + 1] += w * cells[c + 1]; render[p + 2] += w * cells[c + 2]; } } }
		for (let j = 0; j < g.H; j++) for (let i = 0; i < g.W; i++) {
			const c = (j * g.W + i) * 3; let r = 0, gg = 0, b = 0;
			for (let y = ry[j][0]; y <= ry[j][1]; y++) { const wy = g.by[j][y]; for (let x = rx[i][0]; x <= rx[i][1]; x++) { const w = wy * g.bx[i][x]; const p = (y * t.w + x) * 3; r += w * (t.rgb[p] - render[p]); gg += w * (t.rgb[p + 1] - render[p + 1]); b += w * (t.rgb[p + 2] - render[p + 2]); } }
			const m = mass[c / 3];
			if (m < 1e-6) continue;
			cells[c] = (cells[c] + r / m) * (1 - lambda) + means[c] * lambda; cells[c + 1] = (cells[c + 1] + gg / m) * (1 - lambda) + means[c + 1] * lambda; cells[c + 2] = (cells[c + 2] + b / m) * (1 - lambda) + means[c + 2] * lambda;
		}
	}
	const vecs = [];
	for (let sj = 0; sj < g.Hs; sj++) for (let si = 0; si < g.Ws; si++) {
		const v = new Float32Array(g.bw * g.bh * 3);
		for (let b = 0; b < g.bh; b++) for (let a = 0; a < g.bw; a++) { const c = ((sj * g.bh + b) * g.W + si * g.bw + a) * 3; oklab(Math.min(1, Math.max(0, cells[c])), Math.min(1, Math.max(0, cells[c + 1])), Math.min(1, Math.max(0, cells[c + 2])), v, (b * g.bw + a) * 3); }
		vecs.push(v);
	}
	return vecs;
}
function blockMeansRaw(g, t) {
	const out = new Float32Array(g.W * g.H * 3);
	for (let j = 0; j < g.H; j++) for (let i = 0; i < g.W; i++) {
		let r = 0, gg = 0, b = 0, n = 0;
		for (let y = 0; y < t.h; y++) { const wy = g.by[j][y]; if (wy < 1e-3) continue; for (let x = 0; x < t.w; x++) { const w = wy * g.bx[i][x]; const p = (y * t.w + x) * 3; r += w * t.rgb[p]; gg += w * t.rgb[p + 1]; b += w * t.rgb[p + 2]; n += w; } }
		const c = (j * g.W + i) * 3;
		if (n > 1e-6) { out[c] = r / n; out[c + 1] = gg / n; out[c + 2] = b / n; } else out[c] = out[c + 1] = out[c + 2] = 0.5;
	}
	return out;
}

/** k-means codebook -> [K][cells][3] 8-bit sRGB, sorted by brightness. */
function toBook8(cents) {
	return cents.map((v) => { const e = []; for (let i = 0; i < v.length; i += 3) e.push(oklabToSrgb(v[i], v[i + 1], v[i + 2]).map((x) => Math.round(x * 255))); return e; })
		.sort((a, b) => a.flat().reduce((p, c) => p + c, 0) - b.flat().reduce((p, c) => p + c, 0));
}
/**
 * Trains (or loads from cache) a block codebook. Ns: list of target char counts whose grids are pooled (a single
 * book for several tiers). mode "means" = blur-weighted cell means, "ls" = least-squares cells through the blur.
 */
export async function trainBook({ bw, bh, Ns, sigma = 0.5, K = 90, mode = "means", seed = 7, limit = 700, lambda = 0.02, cw = 1 }) {
	const key = `book-${bw}x${bh}-N${Ns.join("_")}-s${sigma}-K${K}-${mode}${mode === "ls" || mode === "mix" ? lambda : ""}${seed !== 7 ? `-seed${seed}` : ""}${limit !== 700 ? `-l${limit}` : ""}${cw !== 1 ? `-cw${cw}` : ""}.json`;
	const file = new URL(key, CACHE);
	if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
	const train = await trainTargets(limit);
	const vecs = [];
	for (const N of Ns) for (const t of train) { const g = blockGrid(t, N, bw, bh, sigma); vecs.push(...(mode === "ls" || (mode === "mix" && N <= 48) ? blockVectorsLS(g, t, lambda) : blockVectors(g, t))); }
	// cw > 1 weights chroma in the k-means distance (more codewords for colourful patches)
	if (cw !== 1) for (const v of vecs) for (let i = 0; i < v.length; i += 3) { v[i + 1] *= cw; v[i + 2] *= cw; }
	const cents = kmeansVec(vecs, K, 20, seed);
	if (cw !== 1) for (const v of cents) for (let i = 0; i < v.length; i += 3) { v[i + 1] /= cw; v[i + 2] /= cw; }
	const book = toBook8(cents);
	writeFileSync(file, JSON.stringify(book));
	return book;
}

/** Quantises a codebook's colours to a shared P-colour palette (k-means in Oklab). Returns { palette:[P][3], book:[K][cells] indices, book8 }. */
export function paletteBook(book8, P, seed = 3) {
	const cols = book8.flat();
	const uniq = [...new Map(cols.map((c) => [c.join(","), c])).values()];
	if (!P || uniq.length <= P) { const map = new Map(uniq.map((c, i) => [c.join(","), i])); return { palette: uniq, book: book8.map((e) => e.map((c) => map.get(c.join(",")))), book8 }; }
	const vecs = cols.map((c) => { const o = new Float32Array(3); oklab(c[0] / 255, c[1] / 255, c[2] / 255, o, 0); return o; });
	const cents = kmeansVec(vecs, P, 30, seed).sort((a, b) => a[0] - b[0]);
	const palette = cents.map((v) => oklabToSrgb(v[0], v[1], v[2]).map((x) => Math.round(x * 255)));
	const plab = palette.map((c) => { const o = new Float32Array(3); oklab(c[0] / 255, c[1] / 255, c[2] / 255, o, 0); return o; });
	const idx = vecs.map((v) => { let b = 0, bd = Infinity; for (let k = 0; k < P; k++) { const d = (v[0] - plab[k][0]) ** 2 + (v[1] - plab[k][1]) ** 2 + (v[2] - plab[k][2]) ** 2; if (d < bd) { bd = d; b = k; } } return b; });
	const cells = book8[0].length;
	const book = book8.map((_, k) => Array.from({ length: cells }, (_, s) => idx[k * cells + s]));
	return { palette, book, book8: book.map((e) => e.map((i) => palette[i])) };
}

export const toFloat = (book8) => book8.map((e) => e.map((c) => c.map((v) => v / 255)));
/** Model dE of a codebook on the corpus at ~N chars. Returns { dE, chars }. */
export async function evalBook(book8, { bw, bh, N, sigma = 0.5, mode = "renorm", initMode = "means", names } = {}) {
	const book = toFloat(book8);
	let sum = 0, chars = 0, n = 0;
	for (const { t, name } of await corpusTargets()) {
		if (names && !names.includes(name)) continue;
		const g = blockGrid(t, N, bw, bh, sigma, mode);
		const init = (initMode === "ls" ? blockVectorsLS(g, t) : blockVectors(g, t)).map((v) => nearestEntry(book, v));
		const r = icmSym(g, t, book, init);
		sum += r.dE; chars += g.Ws * g.Hs; n++;
	}
	return { dE: sum / n, chars: chars / n };
}

const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
/**
 * 1-D basis for the backdrop-filter ("mirror") variant: only the visible part [0, extent] of each cell exists (the
 * backdrop is clipped to the wrapper before it is blurred) and it is reflected about both ends. Cells that lie
 * wholly below the visible edge get zero weight. (sandbox.basis1d's mirror mode keeps hidden cells at full width.)
 */
export function basisMirror(n, extent, len, s, sub = 4) {
	const out = Array.from({ length: n }, () => new Float32Array(len));
	const G = (a, b, xc) => 0.5 * (erf((b - xc) / (s * Math.SQRT2)) - erf((a - xc) / (s * Math.SQRT2)));
	for (let x = 0; x < len; x++) {
		const acc = new Float64Array(n);
		for (let k = 0; k < sub; k++) {
			const xc = ((x + (k + 0.5) / sub) / len) * extent;
			const w = new Float64Array(n);
			let tot = 0;
			for (let i = 0; i < n; i++) {
				const a = i, b = Math.min(i + 1, extent);
				if (b <= a) continue;
				w[i] = G(a, b, xc) + G(-b, -a, xc) + G(2 * extent - b, 2 * extent - a, xc) + G(a + 2 * extent, b + 2 * extent, xc) + G(a - 2 * extent, b - 2 * extent, xc);
				tot += w[i];
			}
			for (let i = 0; i < n; i++) acc[i] += w[i] / tot / sub;
		}
		for (let i = 0; i < n; i++) out[i][x] = acc[i];
	}
	return out;
}
