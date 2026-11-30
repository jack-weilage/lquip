// Shared helpers for the prior-art reproductions: colour maths, analysis targets, and an offline
// forward model of the Rada "paper" renderer (six neutral hard-light radial blobs over a base field).
//
// The forward model rests on one observation (also used by Gaubee/lqip-blurhash): hard-light with a
// neutral grey source g is affine in the backdrop B (per sRGB-encoded channel):
//   g <= .5:  2g * B                      (multiply)
//   g >  .5:  (2g - 1) + 2(1 - g) * B     (screen)
// and source-over with alpha keeps it affine, so the whole six-layer stack collapses to
//   out(x, y) = M(x, y) * base(x, y) + N(x, y)
// with M and N depending only on the six cell values and the fixed geometry.

export function srgbToLinear(v) {
	return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
}
export function linearToSrgb(v) {
	return v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v;
}
/** sRGB in 0..1 -> Oklab [L, a, b]. */
export function srgbToOklab(r, g, b) {
	const lr = srgbToLinear(r);
	const lg = srgbToLinear(g);
	const lb = srgbToLinear(b);
	const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
	const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
	const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
}
/** Oklab -> sRGB in 0..1, clipped per channel (what Chromium paints for out-of-gamut oklab()). */
export function oklabToSrgb(L, a, b) {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const clip = (v) => Math.min(1, Math.max(0, v));
	return [
		clip(linearToSrgb(clip(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s))),
		clip(linearToSrgb(clip(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s))),
		clip(linearToSrgb(clip(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s))),
	];
}

/**
 * Loads an image as a small analysis target.
 * Returns { width, height, rgb: Float64Array (0..1), lab: Float64Array }.
 */
export async function loadTarget(imagePath, sharp, longSide = 24) {
	const meta = await sharp(imagePath).metadata();
	const scale = longSide / Math.max(meta.width, meta.height);
	const width = Math.max(1, Math.round(meta.width * scale));
	const height = Math.max(1, Math.round(meta.height * scale));
	const data = await sharp(imagePath).removeAlpha().toColourspace("srgb").resize({ width, height, fit: "fill" }).raw().toBuffer();
	const rgb = new Float64Array(width * height * 3);
	const lab = new Float64Array(width * height * 3);
	for (let i = 0; i < width * height; i++) {
		const r = data[i * 3] / 255;
		const g = data[i * 3 + 1] / 255;
		const b = data[i * 3 + 2] / 255;
		rgb.set([r, g, b], i * 3);
		lab.set(srgbToOklab(r, g, b), i * 3);
	}
	return { width, height, rgb, lab, sourceWidth: meta.width, sourceHeight: meta.height };
}

/** Mean Oklab distance x100 between an sRGB render (Float64Array 0..1) and a target's lab. */
export function meanDeltaE(rgb, target) {
	let sum = 0;
	const n = target.width * target.height;
	for (let i = 0; i < n; i++) {
		const p = srgbToOklab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
		sum += Math.hypot(p[0] - target.lab[i * 3], p[1] - target.lab[i * 3 + 1], p[2] - target.lab[i * 3 + 2]);
	}
	return (sum / n) * 100;
}

// ---------------------------------------------------------------------------------------------
// The Rada "paper" light field.

const STOPS = [
	[0, 1],
	[0.1, 0.98],
	[0.2, 0.92],
	[0.3, 0.82],
	[0.4, 0.68],
	[0.6, 0.32],
	[0.7, 0.18],
	[0.8, 0.08],
	[0.9, 0.02],
	[1, 0],
];
function alphaAt(radius) {
	if (radius >= 1) return 0;
	for (let i = 1; i < STOPS.length; i++) {
		const [x0, a0] = STOPS[i - 1];
		const [x1, a1] = STOPS[i];
		if (radius <= x1) return a0 + ((a1 - a0) * (radius - x0)) / (x1 - x0);
	}
	return 0;
}

/** Geometry of the six blobs: `rotated` is the Gaubee odd-mode layout (2 columns x 3 rows). */
export function paperGeometry(rotated = false) {
	return rotated
		? {
				rx: 0.75,
				ry: 0.5,
				centres: [
					[0.25, 5 / 6],
					[0.25, 0.5],
					[0.25, 1 / 6],
					[0.75, 5 / 6],
					[0.75, 0.5],
					[0.75, 1 / 6],
				],
			}
		: {
				rx: 0.5,
				ry: 0.75,
				centres: [
					[1 / 6, 0.25],
					[0.5, 0.25],
					[5 / 6, 0.25],
					[1 / 6, 0.75],
					[0.5, 0.75],
					[5 / 6, 0.75],
				],
			};
}

const maskCache = new Map();
export function paperMasks(width, height, rotated = false) {
	const key = `${width}x${height}:${rotated}`;
	let masks = maskCache.get(key);
	if (!masks) {
		const { rx, ry, centres } = paperGeometry(rotated);
		masks = centres.map(([cx, cy]) => {
			const m = new Float64Array(width * height);
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					m[y * width + x] = alphaAt(Math.hypot(((x + 0.5) / width - cx) / rx, ((y + 0.5) / height - cy) / ry));
				}
			}
			return m;
		});
		maskCache.set(key, masks);
	}
	return masks;
}

/**
 * Affine transfer of the six hard-light layers. `greys` are the six layer greys in 0..1 (layer 0 is
 * the top-most, as in the CSS). Returns { M, N } per pixel.
 */
export function paperTransfer(greys, masks, count) {
	const M = new Float64Array(count).fill(1);
	const N = new Float64Array(count);
	for (let layer = 5; layer >= 0; layer--) {
		const g = greys[layer];
		const mul = g <= 0.5 ? 2 * g : 2 * (1 - g);
		const off = g <= 0.5 ? 0 : 2 * g - 1;
		const mask = masks[layer];
		for (let i = 0; i < count; i++) {
			const a = mask[i];
			const lm = 1 - a + a * mul;
			N[i] = lm * N[i] + a * off;
			M[i] *= lm;
		}
	}
	return { M, N };
}

/** Renders base (Float64Array rgb per pixel, or a single [r,g,b]) through a transfer. */
export function applyTransfer({ M, N }, base, count, out = new Float64Array(count * 3)) {
	const flat = base.length === 3;
	for (let i = 0; i < count; i++) {
		for (let c = 0; c < 3; c++) {
			const b = flat ? base[c] : base[i * 3 + c];
			out[i * 3 + c] = Math.min(1, Math.max(0, M[i] * b + N[i]));
		}
	}
	return out;
}

/** Rada's cell grey (article decoder): 20%, 40%, 60%, 80%. */
export const cellGrey = (q) => 0.2 + 0.2 * q;
/** Rada's 8-bit base colour codebook. */
export function radaBaseLab(ll, aaa, bbb) {
	return [(ll / 3) * 0.6 + 0.2, (aaa / 8) * 0.7 - 0.35, ((bbb + 1) / 8) * 0.7 - 0.35];
}
export function packRada(cells, ll, aaa, bbb) {
	let value = (ll << 6) | (aaa << 3) | bbb;
	for (let i = 0; i < 6; i++) value |= cells[i] << (18 - i * 2);
	return value - 2 ** 19;
}

/**
 * Coordinate descent over the six 2-bit cells for a fixed base field. `baseRgb` is a flat [r,g,b] or a
 * per-pixel array. Returns { cells, score }.
 */
export function fitCells(target, masks, baseRgb, start = [2, 2, 2, 2, 2, 2]) {
	const count = target.width * target.height;
	const cells = [...start];
	const scratch = new Float64Array(count * 3);
	const evaluate = () => meanDeltaE(applyTransfer(paperTransfer(cells.map(cellGrey), masks, count), baseRgb, count, scratch), target);
	let best = evaluate();
	for (let sweep = 0; sweep < 6; sweep++) {
		let changed = false;
		for (let i = 0; i < 6; i++) {
			const original = cells[i];
			let bestValue = original;
			for (let v = 0; v < 4; v++) {
				if (v === original) continue;
				cells[i] = v;
				const score = evaluate();
				if (score < best - 1e-9) {
					best = score;
					bestValue = v;
				}
			}
			cells[i] = bestValue;
			if (bestValue !== original) changed = true;
		}
		if (!changed) break;
	}
	return { cells, score: best };
}

// ---------------------------------------------------------------------------------------------
// BlurHash (vendored minimal encoder + decoder, after woltapp/blurhash, MIT).

const B83 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~";
const enc83 = (value, length) => {
	let out = "";
	for (let i = 1; i <= length; i++) out += B83[Math.floor(value / 83 ** (length - i)) % 83];
	return out;
};
const dec83 = (text) => [...text].reduce((value, ch) => value * 83 + B83.indexOf(ch), 0);
const signPow = (v, e) => Math.sign(v) * Math.abs(v) ** e;
const to8 = (v) => Math.round(Math.min(1, Math.max(0, linearToSrgb(v))) * 255);

/** pixels: Uint8 RGB(A) raw, channels 3 or 4. Returns the BlurHash string. */
export function blurhashEncode(pixels, width, height, channels, cx, cy) {
	const factors = [];
	for (let j = 0; j < cy; j++) {
		for (let i = 0; i < cx; i++) {
			const norm = i === 0 && j === 0 ? 1 : 2;
			let r = 0;
			let g = 0;
			let b = 0;
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					const basis = norm * Math.cos((Math.PI * i * x) / width) * Math.cos((Math.PI * j * y) / height);
					const p = (y * width + x) * channels;
					r += basis * srgbToLinear(pixels[p] / 255);
					g += basis * srgbToLinear(pixels[p + 1] / 255);
					b += basis * srgbToLinear(pixels[p + 2] / 255);
				}
			}
			const scale = 1 / (width * height);
			factors.push([r * scale, g * scale, b * scale]);
		}
	}
	const [dc, ...ac] = factors;
	let hash = enc83(cx - 1 + (cy - 1) * 9, 1);
	let maxValue = 1;
	if (ac.length) {
		const actualMax = Math.max(...ac.flat().map(Math.abs));
		const q = Math.floor(Math.max(0, Math.min(82, Math.floor(actualMax * 166 - 0.5))));
		maxValue = (q + 1) / 166;
		hash += enc83(q, 1);
	} else hash += enc83(0, 1);
	hash += enc83((to8(dc[0]) << 16) + (to8(dc[1]) << 8) + to8(dc[2]), 4);
	const quant = (v) => Math.floor(Math.max(0, Math.min(18, Math.floor(signPow(v / maxValue, 0.5) * 9 + 9.5))));
	for (const f of ac) hash += enc83(quant(f[0]) * 19 * 19 + quant(f[1]) * 19 + quant(f[2]), 2);
	return hash;
}

/** Decodes a BlurHash to width x height sRGB bytes (RGB). */
export function blurhashDecode(hash, width, height) {
	const size = dec83(hash[0]);
	const cy = Math.floor(size / 9) + 1;
	const cx = (size % 9) + 1;
	const maxValue = (dec83(hash[1]) + 1) / 166;
	const colors = [];
	const dc = dec83(hash.slice(2, 6));
	colors.push([srgbToLinear((dc >> 16) / 255), srgbToLinear(((dc >> 8) & 255) / 255), srgbToLinear((dc & 255) / 255)]);
	for (let i = 1; i < cx * cy; i++) {
		const v = dec83(hash.slice(4 + i * 2, 6 + i * 2));
		colors.push([
			signPow((Math.floor(v / 361) - 9) / 9, 2) * maxValue,
			signPow(((Math.floor(v / 19) % 19) - 9) / 9, 2) * maxValue,
			signPow(((v % 19) - 9) / 9, 2) * maxValue,
		]);
	}
	const out = new Uint8Array(width * height * 3);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			let r = 0;
			let g = 0;
			let b = 0;
			for (let j = 0; j < cy; j++) {
				for (let i = 0; i < cx; i++) {
					const basis = Math.cos((Math.PI * x * i) / width) * Math.cos((Math.PI * y * j) / height);
					const c = colors[i + j * cx];
					r += c[0] * basis;
					g += c[1] * basis;
					b += c[2] * basis;
				}
			}
			out.set([to8(r), to8(g), to8(b)], (y * width + x) * 3);
		}
	}
	return out;
}

export const hex2 = (v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
/** Shortest hex for an sRGB byte triple (#rgb when exact, else #rrggbb). */
export function hexColor(r, g, b) {
	const full = hex2(r) + hex2(g) + hex2(b);
	return full[0] === full[1] && full[2] === full[3] && full[4] === full[5] ? `#${full[0]}${full[2]}${full[4]}` : `#${full}`;
}
