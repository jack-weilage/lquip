// Offline forward model of the shipped 20-bit decoder (src/css/lqip-decoder.css) and of the
// format-compatible decoder tweaks studied in this lab. Reference implementation: slow, general,
// used to verify the fast encoder and the CSS against each other. encoder.mjs does not import it.
//
// Six radial blobs of a neutral grey, each `hard-light` over what is below, over a flat Oklab base.
// hard-light with a grey source g is affine in the (sRGB-encoded) backdrop B:
//   g <= .5:  2g * B                      g > .5:  (2g - 1) + 2(1 - g) * B
// and source-over with coverage a keeps it affine, so the stack is out = M(x,y) * base + N(x,y).

export function srgbToLinear(v) {
	return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
}
export function linearToSrgb(v) {
	return v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v;
}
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
/** Oklab -> sRGB 0..1, clipped per channel (what Chromium paints for an out-of-gamut oklab()). */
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

/** The shipped decoder's parameters. Tweaks override individual fields. */
export const SHIPPED = {
	// Alpha profile of a blob against normalised radius: the 10 stops of the shipped gradient.
	stops: [[0, 1], [0.1, 0.98], [0.2, 0.92], [0.3, 0.82], [0.4, 0.68], [0.6, 0.32], [0.7, 0.18], [0.8, 0.08], [0.9, 0.02], [1, 0]],
	rx: 0.5,
	ry: 0.75,
	cx: [0.1667, 0.5, 0.8333],
	cy: [0.25, 0.75],
	greys: [0.2, 0.4, 0.6, 0.8],
	L: [0.2, 0.4, 0.6, 0.8],
	a: [-0.35, -0.2625, -0.175, -0.0875, 0, 0.0875, 0.175, 0.2625],
	b: [-0.2625, -0.175, -0.0875, 0, 0.0875, 0.175, 0.2625, 0.35],
	// Tweak 4 only: mode "normal" paints each blob with plain alpha-over in the base colour shifted
	// in Oklab lightness by deltas[cell] instead of a hard-light grey.
	mode: "hard-light",
	deltas: null,
};

export function alphaAt(stops, t) {
	if (t >= stops[stops.length - 1][0]) return stops[stops.length - 1][1];
	for (let i = 1; i < stops.length; i++) {
		const [x0, a0] = stops[i - 1];
		const [x1, a1] = stops[i];
		if (t <= x1) return a0 + ((a1 - a0) * (t - x0)) / (x1 - x0);
	}
	return 0;
}

/** Coverage of the six blobs sampled at pixel centres of a width x height box. Layer 0 is on top. */
export function masks(width, height, cfg = SHIPPED) {
	const out = [];
	for (let i = 0; i < 6; i++) {
		const cx = cfg.cx[i % 3];
		const cy = cfg.cy[(i / 3) | 0];
		const m = new Float64Array(width * height);
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				m[y * width + x] = alphaAt(cfg.stops, Math.hypot(((x + 0.5) / width - cx) / cfg.rx, ((y + 0.5) / height - cy) / cfg.ry));
			}
		}
		out.push(m);
	}
	return out;
}

export function unpack(value) {
	const v = value + 2 ** 19;
	const cells = [];
	for (let i = 0; i < 6; i++) cells.push((v >> (18 - i * 2)) & 3);
	return { cells, ll: (v >> 6) & 3, aaa: (v >> 3) & 7, bbb: v & 7 };
}
export function pack(cells, ll, aaa, bbb) {
	let v = (ll << 6) | (aaa << 3) | bbb;
	for (let i = 0; i < 6; i++) v |= cells[i] << (18 - i * 2);
	return v - 2 ** 19;
}
export function baseRgb(ll, aaa, bbb, cfg = SHIPPED) {
	return oklabToSrgb(cfg.L[ll], cfg.a[aaa], cfg.b[bbb]);
}

/** M and N fields of the hard-light stack for six cell values. */
export function transfer(cells, layerMasks, cfg = SHIPPED) {
	const count = layerMasks[0].length;
	const M = new Float64Array(count).fill(1);
	const N = new Float64Array(count);
	for (let layer = 5; layer >= 0; layer--) {
		const g = cfg.greys[cells[layer]];
		const mul = g <= 0.5 ? 2 * g : 2 * (1 - g);
		const off = g <= 0.5 ? 0 : 2 * g - 1;
		const mask = layerMasks[layer];
		for (let i = 0; i < count; i++) {
			const lm = 1 - mask[i] + mask[i] * mul;
			N[i] = lm * N[i] + mask[i] * off;
			M[i] *= lm;
		}
	}
	return { M, N };
}

/** Renders a payload (the signed --lqip integer) to sRGB 0..1, width x height, pixel centres. */
export function render(value, width, height, cfg = SHIPPED, layerMasks = masks(width, height, cfg)) {
	const { cells, ll, aaa, bbb } = unpack(value);
	const base = baseRgb(ll, aaa, bbb, cfg);
	const out = new Float64Array(width * height * 3);
	if (cfg.mode === "normal") {
		const clampL = (v) => Math.min(1, Math.max(0, v));
		for (let i = 0; i < width * height; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = base[c];
		for (let layer = 5; layer >= 0; layer--) {
			const colour = oklabToSrgb(clampL(cfg.L[ll] + cfg.deltas[cells[layer]]), cfg.a[aaa], cfg.b[bbb]);
			const mask = layerMasks[layer];
			for (let i = 0; i < width * height; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] += mask[i] * (colour[c] - out[i * 3 + c]);
		}
		return out;
	}
	const { M, N } = transfer(cells, layerMasks, cfg);
	for (let i = 0; i < width * height; i++) {
		for (let c = 0; c < 3; c++) out[i * 3 + c] = M[i] * base[c] + N[i];
	}
	return out;
}
