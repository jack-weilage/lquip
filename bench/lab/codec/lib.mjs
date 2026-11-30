// Codec lab library: colour maths, image loading, harness-equivalent metrics, linear-basis codecs
// (grid / DCT / PCA), least squares + IRLS fitting, Lloyd-Max quantisers, greedy bit allocation and
// coordinate-descent quantised encoding. Everything here is offline analysis, not CSS.
import { readdir } from "node:fs/promises";
import { dirname, join, parse } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { loadCorpus as harnessLoadCorpus, score as harnessScore } from "../../lib/harness.mjs";

export const LAB = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------------------------
// Colour

const S2L = new Float64Array(256);
for (let i = 0; i < 256; i++) {
	const v = i / 255;
	S2L[i] = v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
}
export function linToLab(lr, lg, lb, out, o, stride) {
	const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
	const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
	const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
	out[o] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
	out[o + stride] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
	out[o + 2 * stride] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
}
/** Interleaved sRGB8 -> planar Oklab Float64Array(3P) [L plane | a plane | b plane]. */
export function rgbToLabPlanar(rgb) {
	const P = rgb.length / 3;
	const out = new Float64Array(3 * P);
	for (let p = 0; p < P; p++) linToLab(S2L[rgb[3 * p]], S2L[rgb[3 * p + 1]], S2L[rgb[3 * p + 2]], out, p, P);
	return out;
}
function gamma8(v) {
	const c = v <= 0 ? 0 : v >= 1 ? 1 : v;
	return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
}
export function labToLin(L, a, b) {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	];
}
/** Planar Oklab -> interleaved sRGB8, clipping per channel in linear light (what browsers do). */
export function labPlanarToRgb(lab) {
	const P = lab.length / 3;
	const out = new Uint8Array(3 * P);
	for (let p = 0; p < P; p++) {
		const [r, g, b] = labToLin(lab[p], lab[p + P], lab[p + 2 * P]);
		out[3 * p] = gamma8(r);
		out[3 * p + 1] = gamma8(g);
		out[3 * p + 2] = gamma8(b);
	}
	return out;
}

// ---------------------------------------------------------------------------------------------
// Images

export function evalSize(width, height, longSide) {
	const scale = longSide / Math.max(width, height);
	return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}
async function rawRgb(input, width, height, blurSigma) {
	let p = sharp(input).removeAlpha().toColourspace("srgb").resize({ width, height, fit: "fill" });
	if (blurSigma) p = p.blur(blurSigma);
	return new Uint8Array(await p.raw().toBuffer());
}
export async function prepareImage(path) {
	const meta = await sharp(path).metadata();
	return prepare({ name: parse(path).name, path, width: meta.width, height: meta.height });
}
async function prepare(image) {
	const [w64, h64] = evalSize(image.width, image.height, 64);
	const [w32, h32] = evalSize(image.width, image.height, 32);
	const [ref64, ref32, blur64] = await Promise.all([
		rawRgb(image.path, w64, h64),
		rawRgb(image.path, w32, h32),
		rawRgb(image.path, w64, h64, 64 * 0.03),
	]);
	return {
		...image,
		portrait: image.height > image.width,
		w64, h64, w32, h32, ref64, ref32, blur64,
		lab64: rgbToLabPlanar(ref64),
		lab32: rgbToLabPlanar(ref32),
	};
}
let corpusCache;
export async function loadCorpus(filter) {
	if (!corpusCache) corpusCache = await Promise.all((await harnessLoadCorpus()).map(prepare));
	return filter ? corpusCache.filter((i) => filter.includes(i.name)) : corpusCache;
}
/** Training images (never the corpus). `flip` adds horizontally mirrored copies. */
export async function loadTrain(dirName = "train", { flip = false, limit = Infinity } = {}) {
	const dir = join(LAB, dirName);
	const files = (await readdir(dir)).filter((f) => f.endsWith(".jpg")).sort().slice(0, limit);
	const out = [];
	for (const f of files) {
		const path = join(dir, f);
		const meta = await sharp(path).metadata();
		const img = await prepare({ name: parse(f).name, path, width: meta.width, height: meta.height });
		out.push(img);
		if (flip) out.push(flipImage(img));
	}
	return out;
}
function flipPlanar(lab, w, h) {
	const P = w * h;
	const out = new Float64Array(lab.length);
	for (let c = 0; c < 3; c++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[c * P + y * w + x] = lab[c * P + y * w + (w - 1 - x)];
	return out;
}
function flipImage(img) {
	return { ...img, name: `${img.name}-f`, flipped: true, lab64: flipPlanar(img.lab64, img.w64, img.h64), lab32: flipPlanar(img.lab32, img.w32, img.h32) };
}

// ---------------------------------------------------------------------------------------------
// Metrics (copied from bench/lib/harness.mjs so that they can run on cached references)

function psnr(a, b) {
	let sum = 0;
	for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
	const mse = sum / a.length;
	return mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse);
}
function meanDeltaE(a, b) {
	const la = rgbToLabPlanar(a);
	const lb = rgbToLabPlanar(b);
	const P = a.length / 3;
	let sum = 0;
	for (let p = 0; p < P; p++) sum += Math.hypot(la[p] - lb[p], la[p + P] - lb[p + P], la[p + 2 * P] - lb[p + 2 * P]);
	return (sum / P) * 100;
}
function ssim(a, b, width, height) {
	const luma = (data) => {
		const out = new Float64Array(width * height);
		for (let i = 0; i < out.length; i++) out[i] = 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
		return out;
	};
	const x = luma(a);
	const y = luma(b);
	const size = 7;
	const c1 = (0.01 * 255) ** 2;
	const c2 = (0.03 * 255) ** 2;
	let total = 0;
	let count = 0;
	for (let top = 0; top + size <= height; top++) {
		for (let left = 0; left + size <= width; left++) {
			let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
			for (let dy = 0; dy < size; dy++) {
				for (let dx = 0; dx < size; dx++) {
					const index = (top + dy) * width + left + dx;
					sx += x[index]; sy += y[index];
					sxx += x[index] * x[index]; syy += y[index] * y[index]; sxy += x[index] * y[index];
				}
			}
			const n = size * size;
			const mx = sx / n, my = sy / n;
			const vx = sxx / n - mx * mx, vy = syy / n - my * my, cov = sxy / n - mx * my;
			total += ((2 * mx * my + c1) * (2 * cov + c2)) / ((mx * mx + my * my + c1) * (vx + vy + c2));
			count++;
		}
	}
	return total / count;
}
/** Harness metrics from a reconstruction given directly at the 32px and 64px evaluation sizes. */
export function fastScore(img, rgb32, rgb64) {
	return {
		dE: meanDeltaE(img.ref32, rgb32),
		ssim: ssim(img.ref32, rgb32, img.w32, img.h32),
		psnr: psnr(img.ref64, rgb64),
		dEBlur: meanDeltaE(img.blur64, rgb64),
	};
}
/** The real harness path: raw RGB at any size -> cubic upscale to the render size -> harness score(). */
export async function exactScore(img, rgb, w, h) {
	const png = await toRender(rgb, w, h, img.renderWidth, img.renderHeight).png().toBuffer();
	return harnessScore(img, png);
}
export function toRender(rgb, w, h, width, height) {
	return sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } }).resize({ width, height, fit: "fill", kernel: "cubic" });
}
export function meanOf(rows, key) {
	return rows.reduce((a, r) => a + r[key], 0) / rows.length;
}
export function fmt(m) {
	return `dE ${m.dE.toFixed(2)} ssim ${m.ssim.toFixed(3)} psnr ${m.psnr.toFixed(2)} dEBlur ${m.dEBlur.toFixed(2)}`;
}

// ---------------------------------------------------------------------------------------------
// 1-D kernels: weight of node i (of n) at sample position t in [0,1].

function clampI(i, n) {
	return i < 0 ? 0 : i >= n ? n - 1 : i;
}
/** Returns Float64Array[n], each of length ts.length. */
export function kernel1d(type, n, ts) {
	const out = Array.from({ length: n }, () => new Float64Array(ts.length));
	if (n === 1) {
		out[0].fill(1);
		return out;
	}
	for (let j = 0; j < ts.length; j++) {
		const t = ts[j];
		const add = (i, w) => {
			out[clampI(i, n)][j] += w;
		};
		if (type === "lin" || type === "linc" || type === "smooth" || type === "smoothc") {
			const u = type.endsWith("c") ? t * (n - 1) : Math.min(n - 1, Math.max(0, t * n - 0.5));
			const i0 = Math.min(n - 2, Math.floor(u));
			let f = u - i0;
			if (type.startsWith("smooth")) f = f * f * (3 - 2 * f);
			add(i0, 1 - f);
			add(i0 + 1, f);
		} else if (type === "cub" || type === "cubc") {
			// Catmull-Rom with clamped (replicated) edge nodes, as libvips "cubic".
			const u = type === "cubc" ? t * (n - 1) : t * n - 0.5;
			const i1 = Math.floor(u);
			const f = u - i1;
			add(i1 - 1, ((-f + 2) * f - 1) * f * 0.5);
			add(i1, ((3 * f - 5) * f * f + 2) * 0.5);
			add(i1 + 1, ((-3 * f + 4) * f + 1) * f * 0.5);
			add(i1 + 2, (f - 1) * f * f * 0.5);
		} else if (type === "bsp" || type === "bspc") {
			const u = type === "bspc" ? t * (n - 1) : t * n - 0.5;
			const i1 = Math.floor(u);
			const f = u - i1;
			add(i1 - 1, (1 - f) ** 3 / 6);
			add(i1, (3 * f ** 3 - 6 * f * f + 4) / 6);
			add(i1 + 1, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6);
			add(i1 + 2, f ** 3 / 6);
		} else if (type.startsWith("gauss")) {
			// Normalised Gaussian blobs at cell centres; sigma in cell units after the name: gauss0.6
			const sigma = Number(type.slice(5) || 0.6) / n;
			let sum = 0;
			const w = new Float64Array(n);
			for (let i = 0; i < n; i++) {
				w[i] = Math.exp(-((t - (i + 0.5) / n) ** 2) / (2 * sigma * sigma));
				sum += w[i];
			}
			for (let i = 0; i < n; i++) out[i][j] = w[i] / sum;
		} else if (type === "cos") {
			for (let i = 0; i < n; i++) out[i][j] = (i ? Math.SQRT2 : 1) * Math.cos(Math.PI * i * t);
		} else if (type === "box") {
			add(Math.min(n - 1, Math.floor(t * n)), 1);
		} else throw new Error(`kernel ${type}`);
	}
	return out;
}
export function centres(m) {
	return Float64Array.from({ length: m }, (_, j) => (j + 0.5) / m);
}

// A "spatial set" is (w, h, portrait) => Float64Array[] of P-length images.
/** nx × ny separable node grid; nodes in row-major order. Transposed for portrait images. */
export function gridSet(nx, ny, kernel, { transpose = true } = {}) {
	return (w, h, portrait) => {
		const [cx, cy] = portrait && transpose ? [ny, nx] : [nx, ny];
		const kx = kernel1d(kernel, cx, centres(w));
		const ky = kernel1d(kernel, cy, centres(h));
		const out = [];
		for (let iy = 0; iy < cy; iy++) for (let ix = 0; ix < cx; ix++) out.push(outer(kx[ix], ky[iy], w, h));
		return out;
	};
}
function outer(fx, fy, w, h) {
	const img = new Float64Array(w * h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img[y * w + x] = fx[x] * fy[y];
	return img;
}
/** DCT-II cosines for a list of [u, v] (u along the long axis when transpose is on). */
export function dctSet(list, { transpose = true } = {}) {
	return (w, h, portrait) => {
		const maxU = Math.max(...list.map((p) => p[0])) + 1;
		const maxV = Math.max(...list.map((p) => p[1])) + 1;
		const swap = portrait && transpose;
		const kx = kernel1d("cos", Math.max(2, swap ? maxV : maxU), centres(w));
		const ky = kernel1d("cos", Math.max(2, swap ? maxU : maxV), centres(h));
		return list.map(([u, v]) => (swap ? outer(kx[v], ky[u], w, h) : outer(kx[u], ky[v], w, h)));
	};
}
export function dctRect(nx, ny) {
	const list = [];
	for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) list.push([u, v]);
	return list;
}
/** ThumbHash-style triangle: u/nx + v/ny < 1. */
export function dctTri(nx, ny) {
	return dctRect(nx, ny).filter(([u, v]) => u * ny + v * nx < nx * ny);
}
/** Linear combinations of a spatial set: rows of `matrix` (K × base count). */
export function combSet(baseSet, matrix) {
	return (w, h, portrait) => {
		const base = baseSet(w, h, portrait);
		return matrix.map((row) => {
			const img = new Float64Array(w * h);
			for (let i = 0; i < row.length; i++) {
				if (!row[i]) continue;
				const b = base[i];
				for (let p = 0; p < img.length; p++) img[p] += row[i] * b[p];
			}
			return img;
		});
	};
}

/**
 * Builds a model from per-channel spatial sets and/or vector-valued sets.
 * parts: [{ ch: 0|1|2, set }, { vec: (w,h,portrait)=>Float64Array(3P)[] }]
 * mean: optional (w,h,portrait)=>Float64Array(3P)
 */
export function makeModel(name, parts, mean) {
	const cache = new Map();
	return {
		name,
		build(w, h, portrait) {
			const key = `${w}x${h}${portrait ? "p" : ""}`;
			if (cache.has(key)) return cache.get(key);
			const P = w * h;
			const Phi = [];
			for (const part of parts) {
				if (part.vec) Phi.push(...part.vec(w, h, portrait));
				else
					for (const img of part.set(w, h, portrait)) {
						const v = new Float64Array(3 * P);
						v.set(img, part.ch * P);
						Phi.push(v);
					}
			}
			const planes = Phi.map((phi) => [0, 1, 2].filter((c) => {
				for (let p = 0; p < P; p++) if (phi[c * P + p] !== 0) return true;
				return false;
			}));
			const built = { K: Phi.length, Phi, mean: mean ? mean(w, h, portrait) : null, P, planes };
			cache.set(key, built);
			return built;
		},
	};
}
export function labModel(name, setL, setA, setB = setA, mean) {
	return makeModel(name, [{ ch: 0, set: setL }, { ch: 1, set: setA }, { ch: 2, set: setB }], mean);
}

// ---------------------------------------------------------------------------------------------
// Linear algebra

export function cholSolve(A, b, n) {
	// A: Float64Array(n*n) symmetric positive definite (overwritten), b: Float64Array(n) -> x
	for (let j = 0; j < n; j++) {
		let d = A[j * n + j];
		for (let k = 0; k < j; k++) d -= A[j * n + k] ** 2;
		d = Math.sqrt(Math.max(d, 1e-14));
		A[j * n + j] = d;
		for (let i = j + 1; i < n; i++) {
			let s = A[i * n + j];
			for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k];
			A[i * n + j] = s / d;
		}
	}
	const x = Float64Array.from(b);
	for (let i = 0; i < n; i++) {
		let s = x[i];
		for (let k = 0; k < i; k++) s -= A[i * n + k] * x[k];
		x[i] = s / A[i * n + i];
	}
	for (let i = n - 1; i >= 0; i--) {
		let s = x[i];
		for (let k = i + 1; k < n; k++) s -= A[k * n + i] * x[k];
		x[i] = s / A[i * n + i];
	}
	return x;
}
/** Symmetric eigendecomposition (cyclic Jacobi). Returns { values, vectors (rows) } sorted descending. */
export function eigSym(Ain, n) {
	const A = Float64Array.from(Ain);
	const V = new Float64Array(n * n);
	for (let i = 0; i < n; i++) V[i * n + i] = 1;
	for (let sweep = 0; sweep < 60; sweep++) {
		let off = 0;
		for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i * n + j] ** 2;
		if (off < 1e-22) break;
		for (let p = 0; p < n; p++) {
			for (let q = p + 1; q < n; q++) {
				const apq = A[p * n + q];
				if (Math.abs(apq) < 1e-300) continue;
				const theta = (A[q * n + q] - A[p * n + p]) / (2 * apq);
				const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
				const c = 1 / Math.sqrt(t * t + 1);
				const s = t * c;
				for (let k = 0; k < n; k++) {
					const akp = A[k * n + p], akq = A[k * n + q];
					A[k * n + p] = c * akp - s * akq;
					A[k * n + q] = s * akp + c * akq;
				}
				for (let k = 0; k < n; k++) {
					const apk = A[p * n + k], aqk = A[q * n + k];
					A[p * n + k] = c * apk - s * aqk;
					A[q * n + k] = s * apk + c * aqk;
				}
				for (let k = 0; k < n; k++) {
					const vkp = V[k * n + p], vkq = V[k * n + q];
					V[k * n + p] = c * vkp - s * vkq;
					V[k * n + q] = s * vkp + c * vkq;
				}
			}
		}
	}
	const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[b * n + b] - A[a * n + a]);
	return {
		values: order.map((i) => A[i * n + i]),
		vectors: order.map((i) => Float64Array.from({ length: n }, (_, k) => V[k * n + i])),
	};
}

// ---------------------------------------------------------------------------------------------
// Fitting

function residual(built, target, coefs) {
	const r = Float64Array.from(target);
	if (built.mean) for (let i = 0; i < r.length; i++) r[i] -= built.mean[i];
	for (let k = 0; k < built.K; k++) {
		const c = coefs[k];
		if (!c) continue;
		const phi = built.Phi[k];
		for (let i = 0; i < r.length; i++) r[i] -= c * phi[i];
	}
	return r;
}
export function reconstruct(built, coefs) {
	const out = new Float64Array(3 * built.P);
	if (built.mean) out.set(built.mean);
	for (let k = 0; k < built.K; k++) {
		const c = coefs[k];
		if (!c) continue;
		const phi = built.Phi[k];
		for (let i = 0; i < out.length; i++) out[i] += c * phi[i];
	}
	return out;
}
export function l1Cost(r) {
	const P = r.length / 3;
	let s = 0;
	for (let p = 0; p < P; p++) s += Math.sqrt(r[p] * r[p] + r[p + P] * r[p + P] + r[p + 2 * P] * r[p + 2 * P]);
	return s / P;
}
/** Weighted least squares. weights: per-pixel (length P) or null. `active`: indices of coefs to fit. */
export function fitLS(built, target, weights = null, active = null, fixed = null) {
	const idx = active ?? Array.from({ length: built.K }, (_, k) => k);
	const n = idx.length;
	const P = built.P;
	const t = Float64Array.from(target);
	if (built.mean) for (let i = 0; i < t.length; i++) t[i] -= built.mean[i];
	if (fixed) for (let k = 0; k < built.K; k++) if (fixed[k]) for (let i = 0; i < t.length; i++) t[i] -= fixed[k] * built.Phi[k][i];
	const A = new Float64Array(n * n);
	const b = new Float64Array(n);
	const wphi = new Float64Array(3 * P);
	for (let a = 0; a < n; a++) {
		const pa = built.Phi[idx[a]];
		const pla = built.planes[idx[a]];
		let s = 0;
		for (const c of pla) {
			const o = c * P;
			if (weights) for (let p = 0; p < P; p++) wphi[o + p] = pa[o + p] * weights[p];
			else for (let p = 0; p < P; p++) wphi[o + p] = pa[o + p];
			for (let p = 0; p < P; p++) s += wphi[o + p] * t[o + p];
		}
		b[a] = s;
		for (let c2 = a; c2 < n; c2++) {
			const pc = built.Phi[idx[c2]];
			const plc = built.planes[idx[c2]];
			let q = 0;
			for (const c of pla) {
				if (!plc.includes(c)) continue;
				const o = c * P;
				for (let p = 0; p < P; p++) q += wphi[o + p] * pc[o + p];
			}
			A[a * n + c2] = q;
			A[c2 * n + a] = q;
		}
	}
	let tr = 0;
	for (let a = 0; a < n; a++) tr += A[a * n + a];
	for (let a = 0; a < n; a++) A[a * n + a] += 1e-9 * (tr / n) + 1e-12;
	const x = cholSolve(A, b, n);
	const coefs = new Float64Array(built.K);
	if (fixed) coefs.set(fixed);
	for (let a = 0; a < n; a++) coefs[idx[a]] = x[a];
	return coefs;
}
/** Minimises the mean Euclidean Oklab error (the dE metric) by iteratively reweighted least squares. */
export function fitL1(built, target, iters = 12, eps = 0.01) {
	let coefs = fitLS(built, target);
	const P = built.P;
	const w = new Float64Array(P);
	for (let it = 0; it < iters; it++) {
		const r = residual(built, target, coefs);
		for (let p = 0; p < P; p++) w[p] = 1 / Math.max(eps, Math.sqrt(r[p] ** 2 + r[p + P] ** 2 + r[p + 2 * P] ** 2));
		coefs = fitLS(built, target, w);
	}
	return coefs;
}

// ---------------------------------------------------------------------------------------------
// Quantisers

/** Lloyd-Max levels for 2^bits levels from samples (1-D k-means, quantile init). */
export function lloyd(samples, nLevels, iters = 40) {
	const s = Float64Array.from(samples).sort();
	if (nLevels <= 1) return Float64Array.of(s.reduce((a, b) => a + b, 0) / s.length);
	let levels = Float64Array.from({ length: nLevels }, (_, i) => s[Math.min(s.length - 1, Math.floor(((i + 0.5) / nLevels) * s.length))]);
	for (let it = 0; it < iters; it++) {
		const sum = new Float64Array(nLevels);
		const cnt = new Float64Array(nLevels);
		let j = 0;
		for (let i = 0; i < s.length; i++) {
			while (j < nLevels - 1 && Math.abs(levels[j + 1] - s[i]) <= Math.abs(levels[j] - s[i])) j++;
			sum[j] += s[i];
			cnt[j]++;
		}
		const next = levels.map((v, i) => (cnt[i] ? sum[i] / cnt[i] : v));
		next.sort();
		levels = next;
	}
	return levels;
}
export function uniformLevels(lo, hi, n) {
	// n levels at bin centres of [lo, hi]
	return Float64Array.from({ length: n }, (_, i) => lo + ((i + 0.5) / n) * (hi - lo));
}
export function uniformLevelsIncl(lo, hi, n) {
	return n === 1 ? Float64Array.of((lo + hi) / 2) : Float64Array.from({ length: n }, (_, i) => lo + (i / (n - 1)) * (hi - lo));
}
export function nearest(levels, v) {
	let best = 0;
	let bd = Infinity;
	for (let i = 0; i < levels.length; i++) {
		const d = Math.abs(levels[i] - v);
		if (d < bd) {
			bd = d;
			best = i;
		}
	}
	return best;
}
export function quantMse(samples, levels) {
	let s = 0;
	for (const v of samples) s += (v - levels[nearest(levels, v)]) ** 2;
	return s / samples.length;
}

/**
 * Quantised encode.
 * mode "round": quantise each LS coefficient independently.
 * mode "cd2": coordinate descent on squared error; "cd1": coordinate descent on mean Oklab distance.
 * Returns { idx, coefs }.
 */
export function encodeQuant(built, target, levels, { mode = "cd1", init = null, sweeps = 12, cont = null } = {}) {
	const K = built.K;
	const P = built.P;
	const c0 = cont ?? init ?? fitLS(built, target);
	const idx = new Int32Array(K);
	const coefs = new Float64Array(K);
	for (let k = 0; k < K; k++) {
		idx[k] = nearest(levels[k], c0[k]);
		coefs[k] = levels[k][idx[k]];
	}
	if (mode === "round") return { idx, coefs };
	const r = residual(built, target, coefs);
	const norms = built.Phi.map((phi) => {
		let s = 0;
		for (let i = 0; i < phi.length; i++) s += phi[i] * phi[i];
		return s;
	});
	// which planes of each basis function are non-zero (speeds the l1 loop for single-channel comps)
	const planes = built.planes;
	const runSweeps = (useL1, maxSweeps) => {
		for (let sweep = 0; sweep < maxSweeps; sweep++) {
			let changed = false;
			for (let k = 0; k < K; k++) {
				const lv = levels[k];
				if (lv.length < 2) continue;
				const phi = built.Phi[k];
				let bestI = idx[k];
				if (!useL1) {
					let dot = 0;
					for (let i = 0; i < r.length; i++) dot += r[i] * phi[i];
					bestI = nearest(lv, coefs[k] + dot / norms[k]);
				} else {
					let bestCost = Infinity;
					const single = planes[k].length === 1 ? planes[k][0] : -1;
					for (let li = 0; li < lv.length; li++) {
						const d = lv[li] - coefs[k];
						let cost = 0;
						if (single >= 0) {
							const o = single * P;
							const o1 = ((single + 1) % 3) * P;
							const o2 = ((single + 2) % 3) * P;
							for (let p = 0; p < P; p++) {
								const x = r[o + p] - d * phi[o + p];
								cost += Math.sqrt(x * x + r[o1 + p] * r[o1 + p] + r[o2 + p] * r[o2 + p]);
							}
						} else {
							for (let p = 0; p < P; p++) {
								const x = r[p] - d * phi[p];
								const y = r[p + P] - d * phi[p + P];
								const z = r[p + 2 * P] - d * phi[p + 2 * P];
								cost += Math.sqrt(x * x + y * y + z * z);
							}
						}
						if (cost < bestCost - 1e-12) {
							bestCost = cost;
							bestI = li;
						}
					}
				}
				if (bestI !== idx[k]) {
					const d = lv[bestI] - coefs[k];
					for (let i = 0; i < r.length; i++) r[i] -= d * phi[i];
					idx[k] = bestI;
					coefs[k] = lv[bestI];
					changed = true;
				}
			}
			if (!changed) break;
		}
	};
	runSweeps(false, sweeps);
	if (mode === "cd1") runSweeps(true, sweeps);
	return { idx, coefs, cost: l1Cost(r) };
}

// ---------------------------------------------------------------------------------------------
// Evaluation helpers

/** Evaluates coefficient vectors (one per image) for a model with the fast metric path. */
export function scoreCoefs(model, img, coefs) {
	const b32 = model.build(img.w32, img.h32, img.portrait);
	const b64 = model.build(img.w64, img.h64, img.portrait);
	return fastScore(img, labPlanarToRgb(reconstruct(b32, coefs)), labPlanarToRgb(reconstruct(b64, coefs)));
}
export function aggregate(rows) {
	return { dE: meanOf(rows, "dE"), ssim: meanOf(rows, "ssim"), psnr: meanOf(rows, "psnr"), dEBlur: meanOf(rows, "dEBlur") };
}
/** Fits each image (unquantised) and scores. fit: "ls" | "l1"; res: 32 | 64. */
export function evalContinuous(model, images, { fit = "l1", res = 32 } = {}) {
	const rows = images.map((img) => {
		const built = res === 32 ? model.build(img.w32, img.h32, img.portrait) : model.build(img.w64, img.h64, img.portrait);
		const target = res === 32 ? img.lab32 : img.lab64;
		const coefs = fit === "l1" ? fitL1(built, target) : fitLS(built, target);
		return scoreCoefs(model, img, coefs);
	});
	return aggregate(rows);
}
/** Continuous coefficients for every image: Float64Array[] (LS or L1). */
export function fitAll(model, images, { fit = "ls", res = 32 } = {}) {
	return images.map((img) => {
		const built = res === 32 ? model.build(img.w32, img.h32, img.portrait) : model.build(img.w64, img.h64, img.portrait);
		const target = res === 32 ? img.lab32 : img.lab64;
		return fit === "l1" ? fitL1(built, target) : fitLS(built, target);
	});
}
export function evalQuant(model, images, levels, opts = {}) {
	const res = opts.res ?? 32;
	const rows = images.map((img) => {
		const built = res === 32 ? model.build(img.w32, img.h32, img.portrait) : model.build(img.w64, img.h64, img.portrait);
		const target = res === 32 ? img.lab32 : img.lab64;
		const { coefs } = encodeQuant(built, target, levels, opts);
		return scoreCoefs(model, img, coefs);
	});
	return aggregate(rows);
}

/**
 * Trains Lloyd-Max tables on training coefficients and allocates bits greedily.
 * trainCoefs: Float64Array[] (one per training image); energy[k]: mean squared basis value.
 * Returns { tables: levels[k][bits], dist[k][bits] }.
 */
export function trainQuantisers(trainCoefs, K, maxBits = 6) {
	const tables = [];
	const dist = [];
	for (let k = 0; k < K; k++) {
		const samples = trainCoefs.map((c) => c[k]);
		tables.push([]);
		dist.push([]);
		for (let b = 0; b <= maxBits; b++) {
			const lv = lloyd(samples, 1 << b);
			tables[k].push(lv);
			dist[k].push(quantMse(samples, lv));
		}
	}
	return { tables, dist };
}
/** Greedy marginal-return allocation of `budget` bits. weightK scales each coefficient's distortion. */
export function allocate(dist, weightK, budget, maxBits = 6) {
	const K = dist.length;
	const bits = new Int32Array(K);
	for (let step = 0; step < budget; step++) {
		let best = -1;
		let gain = -Infinity;
		for (let k = 0; k < K; k++) {
			if (bits[k] >= maxBits) continue;
			const g = (dist[k][bits[k]] - dist[k][bits[k] + 1]) * weightK[k];
			if (g > gain) {
				gain = g;
				best = k;
			}
		}
		bits[best]++;
	}
	return bits;
}
export function basisEnergy(model, w = 32, h = 21) {
	const built = model.build(w, h, false);
	return built.Phi.map((phi) => {
		let s = 0;
		for (let i = 0; i < phi.length; i++) s += phi[i] * phi[i];
		return s / built.P;
	});
}
