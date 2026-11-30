// Numerical sandbox shared by the wildcards experiments: targets at the harness's 32px evaluation size,
// Oklab helpers, and the "hard cells + Gaussian blur, edge-renormalised" render model used by the font carrier.
import { readdir } from "node:fs/promises";
import { dirname, join, parse } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const LAB_DIR = dirname(fileURLToPath(import.meta.url));
export const CORPUS = join(LAB_DIR, "..", "..", "images", "corpus");
export const TRAIN = join(LAB_DIR, "..", "codec", "train");
export const RENDER_LONG = 384;

const LUT = new Float64Array(256);
for (let i = 0; i < 256; i++) { const v = i / 255; LUT[i] = v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }
export function lin(v) { return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }
export function unlin(v) { return v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v; }
/** sRGB (0..1 floats, clamped) -> Oklab, written into out[o..o+2]. */
export function oklab(r, g, b, out, o) {
	const lr = lin(r < 0 ? 0 : r > 1 ? 1 : r), lg = lin(g < 0 ? 0 : g > 1 ? 1 : g), lb = lin(b < 0 ? 0 : b > 1 ? 1 : b);
	const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
	const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
	const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
	out[o] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
	out[o + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
	out[o + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
}
export function oklabToSrgb(L, A, B) {
	const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
	const c = (v) => Math.min(1, Math.max(0, unlin(Math.min(1, Math.max(0, v)))));
	return [c(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), c(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), c(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}

export async function listCorpus() {
	return (await readdir(CORPUS)).filter((f) => /\.(jpe?g|png|webp)$/.test(f)).sort().map((f) => ({ name: parse(f).name, path: join(CORPUS, f) }));
}
export async function listTrain(limit = 400) {
	return (await readdir(TRAIN)).filter((f) => /\.jpg$/.test(f)).sort().slice(0, limit).map((f) => ({ name: parse(f).name, path: join(TRAIN, f) }));
}

/** Loads an image the way the harness scores it: `long` px on the longest side, sRGB floats + Oklab. */
export async function loadTarget(path, long = 32) {
	const meta = await sharp(path).metadata();
	const scale = long / Math.max(meta.width, meta.height);
	const w = Math.max(1, Math.round(meta.width * scale)), h = Math.max(1, Math.round(meta.height * scale));
	const rscale = RENDER_LONG / Math.max(meta.width, meta.height);
	const raw = await sharp(path).removeAlpha().toColourspace("srgb").resize({ width: w, height: h, fit: "fill" }).raw().toBuffer();
	const rgb = new Float32Array(w * h * 3), lab = new Float32Array(w * h * 3);
	for (let p = 0; p < w * h; p++) {
		rgb[p * 3] = raw[p * 3] / 255; rgb[p * 3 + 1] = raw[p * 3 + 1] / 255; rgb[p * 3 + 2] = raw[p * 3 + 2] / 255;
		oklab(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2], lab, p * 3);
	}
	return { w, h, rgb, lab, srcW: meta.width, srcH: meta.height, renderW: Math.round(meta.width * rscale), renderH: Math.round(meta.height * rscale) };
}

/** Mean Oklab dE x100 between an sRGB float render (w*h*3) and the target. */
export function deltaE(render, target) {
	const t = new Float32Array(3);
	let sum = 0;
	const n = target.w * target.h;
	for (let p = 0; p < n; p++) {
		oklab(render[p * 3], render[p * 3 + 1], render[p * 3 + 2], t, 0);
		sum += Math.hypot(t[0] - target.lab[p * 3], t[1] - target.lab[p * 3 + 1], t[2] - target.lab[p * 3 + 2]);
	}
	return (sum / n) * 100;
}

const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
/**
 * 1D basis of n cells of width `cell` (in units of the axis length = 1... expressed in pixels of an axis `len` px long)
 * blurred with a Gaussian of sigma `s` cells and renormalised over the cells that exist ("alpha-key" edge handling).
 * `extent` is how many cells span the axis (may be fractional: the last cell is clipped). Returns n Float32Arrays(len).
 */
export function basis1d(n, extent, len, s, sub = 4, mode = "renorm") {
	const out = Array.from({ length: n }, () => new Float32Array(len));
	const g = (i, xc) => 0.5 * (erf((i + 1 - xc) / (s * Math.SQRT2)) - erf((i - xc) / (s * Math.SQRT2)));
	for (let x = 0; x < len; x++) {
		const acc = new Float64Array(n);
		for (let k = 0; k < sub; k++) {
			const xc = ((x + (k + 0.5) / sub) / len) * extent;
			let tot = 0;
			const w = new Float64Array(n);
			for (let i = 0; i < n; i++) {
				// "mirror": the blurred picture is reflected about both ends of the visible axis (Chromium backdrop-filter)
				w[i] = mode === "mirror" ? g(i, xc) + g(i, -xc) + g(i, 2 * extent - xc) : g(i, xc);
				tot += w[i];
			}
			for (let i = 0; i < n; i++) acc[i] += w[i] / tot / sub;
		}
		for (let i = 0; i < n; i++) out[i][x] = acc[i];
	}
	return out;
}

/** Square-cell grid for a target: W columns across the width, as many rows as needed to cover the height. */
export function gridFor(target, W, s) {
	const aspect = target.renderW / target.renderH;
	const rowsExact = W / aspect;
	const H = Math.ceil(rowsExact - 0.05); // a sliver of a row (<5% of a cell) is not worth a row of bytes
	return { W, H, rowsExact, s, bx: basis1d(W, W, target.w, s), by: basis1d(H, rowsExact, target.h, s) };
}

/** Renders cell colours (array of [r,g,b] floats, row-major) through the grid basis into w*h*3 floats. */
export function renderCells(grid, cols, target) {
	const { W, H, bx, by } = grid;
	const out = new Float32Array(target.w * target.h * 3);
	for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
		const c = cols[j * W + i];
		for (let y = 0; y < target.h; y++) {
			const wy = by[j][y];
			if (wy < 1e-4) continue;
			for (let x = 0; x < target.w; x++) {
				const wgt = wy * bx[i][x];
				if (wgt < 1e-5) continue;
				const p = (y * target.w + x) * 3;
				out[p] += wgt * c[0]; out[p + 1] += wgt * c[1]; out[p + 2] += wgt * c[2];
			}
		}
	}
	return out;
}

/** Box-average colour of each cell (sRGB floats), used to initialise searches. */
export function cellMeans(grid, target) {
	const { W, H } = grid;
	const cols = [];
	for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
		let r = 0, g = 0, b = 0, n = 0;
		for (let y = 0; y < target.h; y++) for (let x = 0; x < target.w; x++) {
			const wgt = grid.bx[i][x] * grid.by[j][y];
			const p = (y * target.w + x) * 3;
			r += wgt * target.rgb[p]; g += wgt * target.rgb[p + 1]; b += wgt * target.rgb[p + 2]; n += wgt;
		}
		cols.push([r / n, g / n, b / n]);
	}
	return cols;
}

/**
 * Iterated conditional modes: per cell, pick the palette entry minimising the true metric (sum of Oklab distances
 * over the pixels the cell touches). `choices(cellIndex)` may restrict the candidate list. Returns indices.
 */
export function icm(grid, target, palette, init, { sweeps = 8, candidates } = {}) {
	const { W, H, bx, by } = grid;
	const idx = init.slice();
	const cur = renderCells(grid, idx.map((k) => palette[k]), target);
	const t = new Float32Array(3);
	const regions = [];
	for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
		const ps = [], ws = [];
		for (let y = 0; y < target.h; y++) for (let x = 0; x < target.w; x++) {
			const wgt = by[j][y] * bx[i][x];
			if (wgt > 2e-3) { ps.push(y * target.w + x); ws.push(wgt); }
		}
		regions.push({ ps, ws });
	}
	for (let sweep = 0; sweep < sweeps; sweep++) {
		let changed = 0;
		for (let c = 0; c < W * H; c++) {
			const { ps, ws } = regions[c];
			const old = palette[idx[c]];
			let best = idx[c], bestErr = Infinity;
			const list = candidates ? candidates(c, idx[c]) : null;
			const count = list ? list.length : palette.length;
			for (let q = 0; q < count; q++) {
				const k = list ? list[q] : q;
				const col = palette[k];
				const dr = col[0] - old[0], dg = col[1] - old[1], db = col[2] - old[2];
				let err = 0;
				for (let n = 0; n < ps.length; n++) {
					const p = ps[n] * 3, wgt = ws[n];
					oklab(cur[p] + wgt * dr, cur[p + 1] + wgt * dg, cur[p + 2] + wgt * db, t, 0);
					err += Math.hypot(t[0] - target.lab[p], t[1] - target.lab[p + 1], t[2] - target.lab[p + 2]);
					if (err >= bestErr) break;
				}
				if (err < bestErr) { bestErr = err; best = k; }
			}
			if (best !== idx[c]) {
				const col = palette[best];
				const dr = col[0] - old[0], dg = col[1] - old[1], db = col[2] - old[2];
				for (let n = 0; n < ps.length; n++) { const p = ps[n] * 3, wgt = ws[n]; cur[p] += wgt * dr; cur[p + 1] += wgt * dg; cur[p + 2] += wgt * db; }
				idx[c] = best; changed++;
			}
		}
		if (!changed) break;
	}
	return { idx, render: cur };
}

export function nearest(palette, col) {
	let best = 0, bd = Infinity;
	const a = new Float32Array(3), b = new Float32Array(3);
	oklab(col[0], col[1], col[2], a, 0);
	for (let k = 0; k < palette.length; k++) {
		oklab(palette[k][0], palette[k][1], palette[k][2], b, 0);
		const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
		if (d < bd) { bd = d; best = k; }
	}
	return best;
}

/** k-means in Oklab over sRGB float samples; returns sRGB float centroids sorted by lightness. */
export function kmeans(samples, k, iters = 25, seed = 1) {
	let s = seed;
	const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
	const labs = samples.map((c) => { const o = new Float32Array(3); oklab(c[0], c[1], c[2], o, 0); return o; });
	// k-means++ style seeding (greedy farthest of a random handful)
	const cents = [labs[Math.floor(rnd() * labs.length)].slice()];
	const dmin = new Float64Array(labs.length).fill(Infinity);
	while (cents.length < k) {
		const last = cents[cents.length - 1];
		let tot = 0;
		for (let n = 0; n < labs.length; n++) { const d = (labs[n][0] - last[0]) ** 2 + (labs[n][1] - last[1]) ** 2 + (labs[n][2] - last[2]) ** 2; if (d < dmin[n]) dmin[n] = d; tot += dmin[n]; }
		let r = rnd() * tot, pick = 0;
		for (let n = 0; n < labs.length; n++) { r -= dmin[n]; if (r <= 0) { pick = n; break; } }
		cents.push(labs[pick].slice());
	}
	const assign = new Int32Array(labs.length);
	for (let it = 0; it < iters; it++) {
		for (let n = 0; n < labs.length; n++) {
			let b = 0, bd = Infinity;
			for (let c = 0; c < k; c++) { const d = (labs[n][0] - cents[c][0]) ** 2 + (labs[n][1] - cents[c][1]) ** 2 + (labs[n][2] - cents[c][2]) ** 2; if (d < bd) { bd = d; b = c; } }
			assign[n] = b;
		}
		const sum = Array.from({ length: k }, () => [0, 0, 0, 0]);
		for (let n = 0; n < labs.length; n++) { const a = sum[assign[n]]; a[0] += labs[n][0]; a[1] += labs[n][1]; a[2] += labs[n][2]; a[3]++; }
		for (let c = 0; c < k; c++) if (sum[c][3]) cents[c] = [sum[c][0] / sum[c][3], sum[c][1] / sum[c][3], sum[c][2] / sum[c][3]];
	}
	return cents.sort((a, b) => a[0] - b[0]).map((c) => oklabToSrgb(c[0], c[1], c[2]));
}
