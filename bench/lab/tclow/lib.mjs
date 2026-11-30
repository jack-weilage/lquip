// tclow lab library: colour maths, training coefficients, render models (alpha-over cone blobs and
// crossed 1-D gradients) and quantiser training with mixed-radix level allocation.
// Read-only imports from the codec lab (bench/lab/codec); nothing there is modified.
import { existsSync, mkdirSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { basis } from "../codec/bases.mjs";
import { lloydP } from "../codec/e18-chroma-safe.mjs";
import { cholSolve, lloyd, loadTrain, quantMse } from "../codec/lib.mjs";
import { dctCoefs } from "../codec/train.mjs";

export const LAB = dirname(fileURLToPath(import.meta.url));
export const CACHE = join(LAB, "cache");
if (!existsSync(CACHE)) mkdirSync(CACHE, { recursive: true });
export { basis };
export const D = basis.list.length; // 96 DCT-II cosines (u < 12, v < 8)

// ---------------------------------------------------------------------------------------------
// Colour. Planar Oklab <-> gamma-encoded sRGB floats, mirroring what Chromium paints for oklab().

/** oklab(L a b) -> gamma sRGB in 0..1 written to out[o..o+2]. L is clamped to [0,1] (CSS does that at
 * parse/computed-value time), channels are clipped after conversion (what Chromium rasterises). */
export function oklabToSrgb(L, a, b, out, o) {
	L = L < 0 ? 0 : L > 1 ? 1 : L;
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	out[o] = gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
	out[o + 1] = gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
	out[o + 2] = gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
}
/** Same conversion without the gamut clip (relative-colour channels r g b keep out-of-range values). */
export function oklabToSrgbRaw(L, a, b, out, o) {
	L = L < 0 ? 0 : L > 1 ? 1 : L;
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const g = (v) => (v < 0 ? -g(-v) : v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
	out[o] = g(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
	out[o + 1] = g(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
	out[o + 2] = g(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
}
function gam(v) {
	return v <= 0 ? 0 : v >= 1 ? 1 : v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}
function lin(v) {
	return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
}
/** Interleaved gamma sRGB floats (3P) -> planar Oklab (3P: L | a | b). */
export function rgbToLabPlanar(rgb, out = new Float64Array(rgb.length)) {
	const P = rgb.length / 3;
	for (let p = 0; p < P; p++) {
		const lr = lin(rgb[3 * p]);
		const lg = lin(rgb[3 * p + 1]);
		const lb = lin(rgb[3 * p + 2]);
		const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
		const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
		const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
		out[p] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
		out[p + P] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
		out[p + 2 * P] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
	}
	return out;
}
export function toRgb8(rgb) {
	const out = new Uint8Array(rgb.length);
	for (let i = 0; i < rgb.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(rgb[i] * 255)));
	return out;
}
/** Mean Oklab distance between a planar target and interleaved gamma-sRGB floats. */
export function meanDist(target, rgb, scratch) {
	const lab = rgbToLabPlanar(rgb, scratch);
	const P = rgb.length / 3;
	let s = 0;
	for (let p = 0; p < P; p++) {
		const x = lab[p] - target[p];
		const y = lab[p + P] - target[p + P];
		const z = lab[p + 2 * P] - target[p + 2 * P];
		s += Math.sqrt(x * x + y * y + z * z);
	}
	return s / P;
}

// ---------------------------------------------------------------------------------------------
// Training coefficients (mean-removed DCT coefficients of the 958 held-out picsum crops + flips).

let trainCache;
export async function trainRows() {
	if (trainCache) return trainCache;
	const file = join(CACHE, "train-dct-flip.f64");
	let flat;
	if (existsSync(file)) flat = new Float64Array((await readFile(file)).buffer.slice(0));
	else {
		const train = await loadTrain("train", { flip: true });
		flat = new Float64Array(train.length * 3 * D);
		train.forEach((img, i) => flat.set(dctCoefs(img.lab64, img.w64, img.h64, img.portrait), i * 3 * D));
		await writeFile(file, Buffer.from(flat.buffer));
	}
	const rows = [];
	for (let i = 0; i < flat.length / (3 * D); i++) {
		const r = flat.slice(i * 3 * D, (i + 1) * 3 * D);
		for (let j = 0; j < 3 * D; j++) r[j] -= basis.mean[j];
		rows.push(r);
	}
	trainCache = rows;
	return rows;
}

// ---------------------------------------------------------------------------------------------
// Ideal (continuous) basis images, sampled at pixel centres of a w×h frame.

const cosCache = new Map();
/** c(u) cos(pi u t) at t = (i+.5)/n, c(0) = 1, c(u>0) = sqrt 2: Float64Array(n). */
export function cosSamples(u, n) {
	const key = `${u}/${n}`;
	if (!cosCache.has(key)) cosCache.set(key, Float64Array.from({ length: n }, (_, i) => (u ? Math.SQRT2 * Math.cos((Math.PI * u * (i + 0.5)) / n) : 1)));
	return cosCache.get(key);
}
export function dctImage(u, v, w, h) {
	const cx = cosSamples(u, w);
	const cy = cosSamples(v, h);
	const img = new Float64Array(w * h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img[y * w + x] = cx[x] * cy[y];
	return img;
}
/** Linear combination of the 96 DCT images (row over basis.list). */
export function comboImage(row, w, h, threshold = 1e-5) {
	const img = new Float64Array(w * h);
	for (let d = 0; d < D; d++) {
		if (Math.abs(row[d]) < threshold) continue;
		const [u, v] = basis.list[d];
		const b = dctImage(u, v, w, h);
		for (let p = 0; p < img.length; p++) img[p] += row[d] * b[p];
	}
	return img;
}

// ---------------------------------------------------------------------------------------------
// Render models.
//
// A renderer turns "control values" (numbers the CSS computes with calc()) into pixels:
//   blobs:  one control colour oklab(L a b) per cell of an nx×ny grid plus a base colour. Painted as
//           two-stop radial gradients (colour -> transparent, radius R cells), alpha-over, row-major,
//           first cell on top, over the base colour. The composite is linear in the cells' sRGB.
//   cross:  L(x,y) ~ g(y) + f(x): a vertical gradient of ny oklab stops and a horizontal grey gradient
//           of nx stops, combined either additively in sRGB (difference chain) or with hard-light.

/** weights[j][p]: contribution of blob j (j = n is the base) to pixel p. */
export function blobWeights(w, h, nx, ny, R, Ry = R) {
	const n = nx * ny;
	const P = w * h;
	const weights = Array.from({ length: n + 1 }, () => new Float64Array(P));
	const rx = R / nx;
	const ry = Ry / ny;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const p = y * w + x;
			let through = 1;
			for (let k = 0; k < n; k++) {
				const cx = ((k % nx) + 0.5) / nx;
				const cy = (Math.floor(k / nx) + 0.5) / ny;
				const d = Math.hypot(((x + 0.5) / w - cx) / rx, ((y + 0.5) / h - cy) / ry);
				const alpha = d >= 1 ? 0 : 1 - d;
				weights[k][p] = through * alpha;
				through *= 1 - alpha;
			}
			weights[n][p] = through;
		}
	}
	return weights;
}
/** Cell-centred linear "hat" weights with clamped ends: hats[i][x] for n stops over m pixels. */
export function hats(n, m) {
	const out = Array.from({ length: n }, () => new Float64Array(m));
	for (let x = 0; x < m; x++) {
		const t = Math.min(n - 1, Math.max(0, ((x + 0.5) / m) * n - 0.5));
		const i0 = Math.min(Math.max(n - 2, 0), Math.floor(t));
		const f = t - i0;
		out[i0][x] += 1 - f;
		if (n > 1) out[i0 + 1][x] += f;
	}
	return out;
}

/** Least squares: coefficients x minimising |sum_j x_j G_j - target|^2 + ridge. G: array of P-vectors. */
export function lsq(G, target, ridge = 1e-6) {
	const n = G.length;
	const A = new Float64Array(n * n);
	const b = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		const gi = G[i];
		let s = 0;
		for (let p = 0; p < target.length; p++) s += gi[p] * target[p];
		b[i] = s;
		for (let j = i; j < n; j++) {
			const gj = G[j];
			let q = 0;
			for (let p = 0; p < target.length; p++) q += gi[p] * gj[p];
			A[i * n + j] = q;
			A[j * n + i] = q;
		}
	}
	let tr = 0;
	for (let i = 0; i < n; i++) tr += A[i * n + i];
	for (let i = 0; i < n; i++) A[i * n + i] += ridge * (tr / n) + 1e-12;
	return cholSolve(A, b, n);
}
export function dot(a, b) {
	let s = 0;
	for (let i = 0; i < a.length; i++) s += a[i] * b[i];
	return s;
}

// ---------------------------------------------------------------------------------------------
// Quantiser training and mixed-radix allocation.

/**
 * pool: [{ ch: 0|1|2, dc: bool, coef: (row) => number, weight }] in priority order.
 * Returns { levels: per pool entry the chosen level count (1 = not coded), tables, gains }.
 *   limit: BigInt, the payload must stay below it (product of all level counts <= limit)
 *   gainLevels: number of per-image gain levels (applies to every non-DC component)
 *   forced: Map(poolIndex -> level count) for the guaranteed chroma DC fields (L4-Lloyd tables)
 *   pow2: restrict level counts to powers of two
 */
export function trainCodec(rows, pool, { limit, gainLevels = 4, forced = new Map(), pow2 = false, maxLevels = 32, fixed = null }) {
	const K = pool.length;
	const coefs = rows.map((r) => Float64Array.from(pool, (c) => c.coef(r)));
	const sigma = pool.map((_, k) => Math.sqrt(coefs.reduce((a, c) => a + c[k] * c[k], 0) / coefs.length));
	const ref = pool.map((c, k) => (!c.dc && c.ch === 0 ? k : -1)).filter((k) => k >= 0).slice(0, 12);
	const sc = coefs.map((c) => (gainLevels > 1 ? Math.max(0.15, Math.sqrt(ref.reduce((a, k) => a + (c[k] / sigma[k]) ** 2, 0) / ref.length)) : 1));
	const norm = coefs.map((c, i) => c.map((v, k) => (pool[k].dc ? v : v / sc[i])));
	const ms2 = sc.reduce((a, v) => a + v * v, 0) / sc.length;
	const samples = pool.map((_, k) => norm.map((c) => c[k]));
	const tableCache = pool.map(() => new Map());
	const table = (k, n) => {
		if (!tableCache[k].has(n)) {
			const lv = forced.has(k) ? lloydP(coefs.map((c) => c[k]), n, 4) : lloyd(samples[k], n);
			tableCache[k].set(n, { lv, d: quantMse(samples[k], lv) * (pool[k].dc ? 1 : ms2) * pool[k].weight });
		}
		return tableCache[k].get(n);
	};
	const levels = new Int32Array(K).fill(1);
	let product = BigInt(gainLevels);
	for (const [k, n] of forced) {
		levels[k] = n;
		product *= BigInt(n);
	}
	if (fixed) {
		fixed.forEach((n, k) => {
			if (forced.has(k)) return;
			levels[k] = n;
			product *= BigInt(n);
		});
	} else {
		for (;;) {
			let best = -1;
			let bestGain = 0;
			let bestN = 0;
			for (let k = 0; k < K; k++) {
				if (forced.has(k)) continue;
				const n = levels[k];
				const next = pow2 ? n * 2 : n + 1;
				if (next > maxLevels) continue;
				if ((product / BigInt(n)) * BigInt(next) > limit) continue;
				const gain = (table(k, n).d - table(k, next).d) / (Math.log2(next) - Math.log2(n));
				if (gain > bestGain) {
					bestGain = gain;
					best = k;
					bestN = next;
				}
			}
			if (best < 0) break;
			product = (product / BigInt(levels[best])) * BigInt(bestN);
			levels[best] = bestN;
		}
	}
	const gains = gainLevels > 1 ? Array.from(lloyd(sc.map(Math.log), gainLevels), Math.exp) : [1];
	return { levels, tables: pool.map((_, k) => (levels[k] > 1 ? Array.from(table(k, levels[k]).lv) : null)), gains, product };
}

/** Polynomial through / near a level table: exact for n <= deg+1, least squares otherwise. Returns coefficients (low order first). */
export function polyFit(table, deg) {
	const n = table.length;
	const d = Math.min(deg, n - 1);
	const G = Array.from({ length: d + 1 }, (_, e) => Float64Array.from({ length: n }, (_, i) => i ** e));
	return Array.from(lsq(G, Float64Array.from(table), 1e-13));
}
export function polyEval(p, i) {
	let v = 0;
	for (let e = p.length - 1; e >= 0; e--) v = v * i + p[e];
	return v;
}
/** Rounds to `sig` significant digits, the way decoder constants are printed. */
export function sig(v, digits = 4) {
	return Math.abs(v) < 1e-9 ? 0 : Number(v.toPrecision(digits));
}
/** Shortest CSS number text for an already rounded value. */
export function num(v) {
	if (Math.abs(v) < 1e-10) return "0";
	let s = String(v);
	if (s.includes("e")) s = v.toFixed(12).replace(/0+$/, "");
	return s.replace(/^(-?)0\./, "$1.");
}
