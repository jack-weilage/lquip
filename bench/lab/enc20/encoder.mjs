// Analysis-by-synthesis encoder for the shipped 20-bit lquip format. Self-contained: no imports,
// no browser, plain typed-array JavaScript that ports to TypeScript as is (see README.md).
//
// The decoder paints six grey radial blobs, each `hard-light` over what is below, on a flat base
// colour. hard-light with a grey source is affine in the backdrop, so for a given payload
//
//     out(p) = M(p) * base + N(p)            (per sRGB-encoded channel, p = pixel)
//
// where M and N depend only on the six 2-bit cells and base only on the other 8 bits.
//
// Stage 1 (exhaustive, exact): in Y'CbCr (a linear map of sRGB-encoded values, in which a grey
// offset N only touches Y') the squared error is a quadratic in the base colour whose coefficients
// are a handful of sums per cell pattern. Those sums factor over the layer stack, so the error of
// all 2^20 payloads is evaluated from ~130 dot products with the image plus one add-multiply per
// payload.
// Stage 2 (perceptual refinement): the best cell pattern of the eight most promising base colours
// is re-scored in Oklab against the full forward model (squared error plus a penalty on the error
// of the average chroma, which keeps the hue of the placeholder honest) and polished by coordinate
// descent over the cells.

// ---------------------------------------------------------------------------------------------
// Decoder constants. These mirror src/css/lqip-decoder.css and must change with it.

/** The shipped decoder. Every field can be overridden to model a decoder tweak. */
export const SHIPPED = {
	/** Blob alpha against normalised radius: the ten stops of each radial-gradient. */
	stops: [[0, 1], [0.1, 0.98], [0.2, 0.92], [0.3, 0.82], [0.4, 0.68], [0.6, 0.32], [0.7, 0.18], [0.8, 0.08], [0.9, 0.02], [1, 0]],
	/** Blob radii as a fraction of the box width and height. */
	rx: 0.5,
	ry: 0.75,
	/** Blob centres. */
	cx: [0.1667, 0.5, 0.8333],
	cy: [0.25, 0.75],
	/** Grey of a cell value 0..3 (hsl lightness). */
	greys: [0.2, 0.4, 0.6, 0.8],
	/** Oklab base colour tables: 4 lightness levels, 8 a levels, 8 b levels. */
	L: [0.2, 0.4, 0.6, 0.8],
	a: [-0.35, -0.2625, -0.175, -0.0875, 0, 0.0875, 0.175, 0.2625],
	b: [-0.2625, -0.175, -0.0875, 0, 0.0875, 0.175, 0.2625, 0.35],
};

export const DEFAULTS = {
	/** Analysis grid. The decoder works in percentages of the box, so one grid serves every aspect ratio. */
	gridW: 18,
	gridH: 12,
	/** Stage 1 weight of the two chroma channels (B'-Y', R'-Y') relative to luma. */
	chromaWeight: 0.5,
	/** Stage 2: how many base colours are refined (0 disables stage 2), and descent sweeps each. */
	refine: 8,
	sweeps: 2,
	/** Stage 2 objective: mean over pixels of (lumaWeight*dL^2 + da^2 + db^2)^(power/2) in Oklab ... */
	lumaWeight: 1,
	power: 2,
	/** ... plus castWeight * |mean (a,b) of render - mean (a,b) of image|^2: keeps the average colour right. */
	castWeight: 8,
	/** ... plus satWeight * (mean chroma of render - mean chroma of image)^2 (studied, not recommended). */
	satWeight: 0,
};

// ---------------------------------------------------------------------------------------------
// Colour helpers

function srgbToLinear(v) {
	return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
}
function linearToSrgb(v) {
	return v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v;
}
function clip01(v) {
	return v < 0 ? 0 : v > 1 ? 1 : v;
}
/** Oklab to sRGB-encoded 0..1, clipped per channel like browsers paint out-of-gamut oklab(). */
function oklabToSrgb(L, a, b) {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		clip01(linearToSrgb(clip01(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s))),
		clip01(linearToSrgb(clip01(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s))),
		clip01(linearToSrgb(clip01(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s))),
	];
}
/** sRGB-encoded 0..1 to linear, tabulated at 12 bits. */
const LINEAR = new Float64Array(4097);
for (let i = 0; i <= 4096; i++) LINEAR[i] = srgbToLinear(i / 4096);

// Y'CbCr (BT.601 weights) of sRGB-encoded values.
const KR = 0.299;
const KG = 0.587;
const KB = 0.114;

// ---------------------------------------------------------------------------------------------
// Tables that depend only on the decoder and the analysis grid

function alphaAt(stops, t) {
	const last = stops.length - 1;
	if (t >= stops[last][0]) return stops[last][1];
	for (let i = 1; i <= last; i++) {
		if (t <= stops[i][0]) {
			const [x0, a0] = stops[i - 1];
			const [x1, a1] = stops[i];
			return a0 + ((a1 - a0) * (t - x0)) / (x1 - x0);
		}
	}
	return 0;
}

function buildTables(decoder, gridW, gridH) {
	const P = gridW * gridH;
	// Coverage of each blob, averaged over 2x2 sub-samples of every analysis cell.
	const masks = [];
	for (let i = 0; i < 6; i++) {
		const cx = decoder.cx[i % 3];
		const cy = decoder.cy[(i / 3) | 0];
		const mask = new Float64Array(P);
		for (let y = 0; y < gridH; y++) {
			for (let x = 0; x < gridW; x++) {
				let sum = 0;
				for (let sy = 0.25; sy < 1; sy += 0.5) {
					for (let sx = 0.25; sx < 1; sx += 0.5) {
						sum += alphaAt(decoder.stops, Math.hypot(((x + sx) / gridW - cx) / decoder.rx, ((y + sy) / gridH - cy) / decoder.ry));
					}
				}
				mask[y * gridW + x] = sum / 4;
			}
		}
		masks.push(mask);
	}

	// A layer of grey g maps the backdrop B to (1 - k*a)*B + off*a, with a the blob coverage.
	const k = [];
	const off = [];
	for (const g of decoder.greys) {
		k.push(g <= 0.5 ? 1 - 2 * g : 2 * g - 1);
		off.push(g <= 0.5 ? 0 : 2 * g - 1);
	}
	// Cell values sharing k give the same M: group them into classes (two for the shipped greys).
	const classK = [];
	const classOf = k.map((value) => {
		let index = classK.findIndex((other) => Math.abs(other - value) < 1e-12);
		if (index === -1) index = classK.push(value) - 1;
		return index;
	});
	const nClass = classK.length;
	const nPattern = nClass ** 6;
	// Class pattern of every 12-bit cell configuration (cell 0, the top layer, is the top digit).
	const patternOf = new Uint16Array(4096);
	for (let c = 0; c < 4096; c++) {
		let pattern = 0;
		for (let i = 0; i < 6; i++) pattern = pattern * nClass + classOf[(c >> (10 - 2 * i)) & 3];
		patternOf[c] = pattern;
	}

	// Configurations ordered so that those sharing a class pattern are adjacent.
	const byPattern = Uint16Array.from({ length: 4096 }, (_, c) => c).sort((x, y) => patternOf[x] - patternOf[y]);

	// The 256 base colours as the decoder paints them.
	const baseRgb = new Float64Array(256 * 3);
	const baseY = new Float64Array(256);
	const baseCb = new Float64Array(256);
	const baseCr = new Float64Array(256);
	for (let code = 0; code < 256; code++) {
		const rgb = oklabToSrgb(decoder.L[code >> 6], decoder.a[(code >> 3) & 7], decoder.b[code & 7]);
		baseRgb.set(rgb, code * 3);
		baseY[code] = KR * rgb[0] + KG * rgb[1] + KB * rgb[2];
		baseCb[code] = rgb[2] - baseY[code];
		baseCr[code] = rgb[0] - baseY[code];
	}
	return { P, gridW, gridH, masks, k, off, classK, classOf, nClass, nPattern, patternOf, byPattern, baseRgb, baseY, baseCb, baseCr, sums: null };
}

/**
 * Image-independent sums for every cell configuration: sum M^2 (per class pattern), sum M*N and
 * sum N^2 (per configuration), optionally weighted per pixel.
 */
function buildSums(tables, weight) {
	const { P, masks, k, off, nPattern, patternOf } = tables;
	const smm = new Float64Array(nPattern);
	const smn = new Float64Array(4096);
	const snn = new Float64Array(4096);
	// Depth-first over the layers from the top one down; U is the product of (1 - k*a) so far and
	// V the part of N contributed so far.
	const U = [];
	const V = [];
	for (let d = 0; d <= 6; d++) {
		U.push(new Float64Array(P));
		V.push(new Float64Array(P));
	}
	U[0].fill(1);
	const walk = (depth, config) => {
		const u = U[depth];
		const v = V[depth];
		if (depth === 6) {
			let mm = 0;
			let mn = 0;
			let nn = 0;
			if (weight) {
				for (let p = 0; p < P; p++) {
					mm += weight[p] * u[p] * u[p];
					mn += weight[p] * u[p] * v[p];
					nn += weight[p] * v[p] * v[p];
				}
			} else {
				for (let p = 0; p < P; p++) {
					mm += u[p] * u[p];
					mn += u[p] * v[p];
					nn += v[p] * v[p];
				}
			}
			smm[patternOf[config]] = mm;
			smn[config] = mn;
			snn[config] = nn;
			return;
		}
		const mask = masks[depth];
		const nu = U[depth + 1];
		const nv = V[depth + 1];
		for (let q = 0; q < 4; q++) {
			const kq = k[q];
			const oq = off[q];
			for (let p = 0; p < P; p++) {
				const ua = u[p] * mask[p];
				nu[p] = u[p] - kq * ua;
				nv[p] = v[p] + oq * ua;
			}
			walk(depth + 1, (config << 2) | q);
		}
	};
	walk(0, 0);
	return { smm, smn, snn };
}

// ---------------------------------------------------------------------------------------------
// Image preparation

/**
 * Box-resamples raw pixels (1 to 4 channels, 8 bit) to the analysis grid. Returns sRGB-encoded
 * r, g, b in 0..1 and the coverage (mean alpha) of each grid cell, or null if nothing is visible.
 */
function resample(data, width, height, channels, gridW, gridH) {
	const P = gridW * gridH;
	const r = new Float64Array(P);
	const g = new Float64Array(P);
	const b = new Float64Array(P);
	const w = new Float64Array(P);
	const hasAlpha = channels === 2 || channels === 4;
	const grey = channels < 3;
	// Overlap of source column/row s with destination cell d, as [first, weights...] spans.
	const spans = (source, dest) => {
		const out = [];
		for (let d = 0; d < dest; d++) {
			const lo = (d * source) / dest;
			const hi = ((d + 1) * source) / dest;
			const first = Math.floor(lo);
			const last = Math.min(source - 1, Math.ceil(hi) - 1);
			const weights = [];
			for (let s = first; s <= last; s++) weights.push((Math.min(hi, s + 1) - Math.max(lo, s)) / (hi - lo));
			out.push({ first, weights });
		}
		return out;
	};
	const xs = spans(width, gridW);
	const ys = spans(height, gridH);
	let opaque = true;
	let visible = false;
	for (let gy = 0; gy < gridH; gy++) {
		for (let gx = 0; gx < gridW; gx++) {
			let sr = 0;
			let sg = 0;
			let sb = 0;
			let sw = 0;
			const ySpan = ys[gy];
			const xSpan = xs[gx];
			for (let j = 0; j < ySpan.weights.length; j++) {
				const row = (ySpan.first + j) * width;
				for (let i = 0; i < xSpan.weights.length; i++) {
					const index = (row + xSpan.first + i) * channels;
					let weight = ySpan.weights[j] * xSpan.weights[i];
					if (hasAlpha) weight *= data[index + channels - 1] / 255;
					sr += weight * data[index];
					sg += weight * data[grey ? index : index + 1];
					sb += weight * data[grey ? index : index + 2];
					sw += weight;
				}
			}
			const p = gy * gridW + gx;
			if (sw > 1e-6) {
				r[p] = sr / sw / 255;
				g[p] = sg / sw / 255;
				b[p] = sb / sw / 255;
				visible = true;
			}
			w[p] = sw;
			if (sw < 0.999) opaque = false;
		}
	}
	return visible ? { r, g, b, weight: opaque ? null : w } : null;
}

// ---------------------------------------------------------------------------------------------
// Encoder

/**
 * Creates an encoder. `options` overrides DEFAULTS; `decoder` overrides SHIPPED (for studying
 * decoder tweaks; leave it out to target the shipped stylesheet).
 */
export function createEncoder(options = {}, decoder = SHIPPED) {
	const opt = { ...DEFAULTS, ...options };
	const dec = { ...SHIPPED, ...decoder };
	const T = buildTables(dec, opt.gridW, opt.gridH);
	const { P, masks, k, off, nClass, nPattern, patternOf, byPattern, baseRgb, baseY, baseCb, baseCr, classK, classOf } = T;
	let opaqueSums = null;

	// Scratch buffers, reused between images.
	const tY = new Float64Array(P);
	const tCb = new Float64Array(P);
	const tCr = new Float64Array(P);
	const tL = new Float64Array(P);
	const tA = new Float64Array(P);
	const tB = new Float64Array(P);
	const fields = [];
	for (let d = 0; d <= 6; d++) fields.push(new Float64Array(P));
	// D[d][prefix]: sum of a_d * U_prefix * T_Y, for every class prefix of length d.
	const D = [];
	for (let d = 0; d < 6; d++) D.push(new Float64Array(nClass ** d));
	const smtY = new Float64Array(nPattern);
	const smtCb = new Float64Array(nPattern);
	const smtCr = new Float64Array(nPattern);
	const sntY = new Float64Array(4096);
	const patternTerm = new Float64Array(256);
	const bestConfig = new Uint16Array(256);
	const bestEnergy = new Float64Array(256);
	const order = new Uint16Array(256);
	const fieldM = new Float64Array(P);
	const fieldN = new Float64Array(P);
	let weight = null;
	let targetChromaA = 0;
	let targetChromaB = 0;
	let targetSat = 0;
	let weightTotal = P;

	/** Stage 2 objective of one payload. */
	function perceptual(config, code) {
		fieldM.fill(1);
		fieldN.fill(0);
		for (let layer = 5; layer >= 0; layer--) {
			const q = (config >> (10 - 2 * layer)) & 3;
			const kq = k[q];
			const oq = off[q];
			const mask = masks[layer];
			for (let p = 0; p < P; p++) {
				const lm = 1 - kq * mask[p];
				fieldN[p] = lm * fieldN[p] + oq * mask[p];
				fieldM[p] *= lm;
			}
		}
		const br = baseRgb[code * 3];
		const bg = baseRgb[code * 3 + 1];
		const bb = baseRgb[code * 3 + 2];
		const { lumaWeight, power, castWeight, satWeight } = opt;
		let sum = 0;
		let sumA = 0;
		let sumB = 0;
		let sumSat = 0;
		for (let p = 0; p < P; p++) {
			const m = fieldM[p];
			const n = fieldN[p];
			const lr = LINEAR[((m * br + n) * 4096 + 0.5) | 0];
			const lg = LINEAR[((m * bg + n) * 4096 + 0.5) | 0];
			const lb = LINEAR[((m * bb + n) * 4096 + 0.5) | 0];
			const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
			const mm = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
			const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
			const oa = 1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s;
			const ob = 0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s;
			const dL = 0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s - tL[p];
			const dA = oa - tA[p];
			const dB = ob - tB[p];
			let e = lumaWeight * dL * dL + dA * dA + dB * dB;
			if (power !== 2) e = power === 1 ? Math.sqrt(e) : e ** (power / 2);
			if (weight) {
				const wp = weight[p];
				sum += wp * e;
				sumA += wp * oa;
				sumB += wp * ob;
				if (satWeight) sumSat += wp * Math.sqrt(oa * oa + ob * ob);
			} else {
				sum += e;
				sumA += oa;
				sumB += ob;
				if (satWeight) sumSat += Math.sqrt(oa * oa + ob * ob);
			}
		}
		sum /= weightTotal;
		if (castWeight) {
			const da = sumA / weightTotal - targetChromaA;
			const db = sumB / weightTotal - targetChromaB;
			sum += castWeight * (da * da + db * db);
		}
		if (satWeight) {
			const ds = sumSat / weightTotal - targetSat;
			sum += satWeight * ds * ds;
		}
		return sum;
	}

	/**
	 * Encodes raw pixels (`channels` 1 to 4, 8 bits each, as sharp's .raw() gives them; any size,
	 * the library passes its 64px analysis copy). Returns the 20-bit value offset by -2^19, ready
	 * for `--lqip`.
	 */
	function encode(data, width, height, channels = 4) {
		const image = resample(data, width, height, channels, opt.gridW, opt.gridH);
		// Nothing visible: neutral mid grey base, alternating light and dark cells cancel best.
		if (!image) return (0b011001100110 << 8) + ((1 << 6) | (4 << 3) | 3) - 2 ** 19;
		weight = image.weight;
		let sums;
		if (weight) sums = buildSums(T, weight);
		else sums = opaqueSums ??= buildSums(T, null);
		const { smm, smn, snn } = sums;

		weightTotal = 0;
		targetChromaA = 0;
		targetChromaB = 0;
		targetSat = 0;
		for (let p = 0; p < P; p++) {
			const r = image.r[p];
			const g = image.g[p];
			const b = image.b[p];
			const wp = weight ? weight[p] : 1;
			const y = KR * r + KG * g + KB * b;
			// Weighted targets: every sum below is linear in the target.
			tY[p] = wp * y;
			tCb[p] = wp * (b - y);
			tCr[p] = wp * (r - y);
			const lr = srgbToLinear(r);
			const lg = srgbToLinear(g);
			const lb = srgbToLinear(b);
			const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
			const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
			const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
			tL[p] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
			tA[p] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
			tB[p] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
			weightTotal += wp;
			targetChromaA += wp * tA[p];
			targetChromaB += wp * tB[p];
			targetSat += wp * Math.hypot(tA[p], tB[p]);
		}
		targetChromaA /= weightTotal;
		targetChromaB /= weightTotal;
		targetSat /= weightTotal;

		// --- Stage 1: projections of the image on the layer stack, per class prefix.
		fields[0].fill(1);
		const project = (depth, prefix) => {
			const u = fields[depth];
			if (depth === 6) {
				let y = 0;
				let cb = 0;
				let cr = 0;
				for (let p = 0; p < P; p++) {
					y += u[p] * tY[p];
					cb += u[p] * tCb[p];
					cr += u[p] * tCr[p];
				}
				smtY[prefix] = y;
				smtCb[prefix] = cb;
				smtCr[prefix] = cr;
				return;
			}
			const mask = masks[depth];
			let d = 0;
			for (let p = 0; p < P; p++) d += mask[p] * u[p] * tY[p];
			D[depth][prefix] = d;
			const next = fields[depth + 1];
			for (let cls = 0; cls < nClass; cls++) {
				const kc = classK[cls];
				for (let p = 0; p < P; p++) next[p] = u[p] * (1 - kc * mask[p]);
				project(depth + 1, prefix * nClass + cls);
			}
		};
		project(0, 0);
		// sum N*T_Y for every configuration: each layer adds off * D[layer][class prefix above it].
		for (let c = 0; c < 4096; c++) {
			let prefix = 0;
			let sum = 0;
			for (let i = 0; i < 6; i++) {
				const q = (c >> (10 - 2 * i)) & 3;
				sum += off[q] * D[i][prefix];
				prefix = prefix * nClass + classOf[q];
			}
			sntY[c] = sum;
		}

		// Error of every payload, up to a constant:
		//   Y':   b^2*SMM + 2b*(SMN - SMT) + SNN - 2*SNT      chroma: b^2*SMM - 2b*SMT
		bestEnergy.fill(Infinity);
		const wc = opt.chromaWeight;
		let lastPattern = -1;
		for (let index = 0; index < 4096; index++) {
			const c = byPattern[index];
			const pattern = patternOf[c];
			if (pattern !== lastPattern) {
				lastPattern = pattern;
				const mm = smm[pattern];
				const my = smtY[pattern];
				const mcb = smtCb[pattern];
				const mcr = smtCr[pattern];
				for (let code = 0; code < 256; code++) {
					const y = baseY[code];
					const cb = baseCb[code];
					const cr = baseCr[code];
					patternTerm[code] = y * y * mm - 2 * y * my + wc * ((cb * cb + cr * cr) * mm - 2 * (cb * mcb + cr * mcr));
				}
			}
			const e0 = snn[c] - 2 * sntY[c];
			const slope = 2 * smn[c];
			for (let code = 0; code < 256; code++) {
				const e = e0 + slope * baseY[code] + patternTerm[code];
				if (e < bestEnergy[code]) {
					bestEnergy[code] = e;
					bestConfig[code] = c;
				}
			}
		}

		// --- Stage 2: refine the most promising base colours on the perceptual objective.
		for (let code = 0; code < 256; code++) order[code] = code;
		order.sort((x, y) => bestEnergy[x] - bestEnergy[y]);
		let best = (bestConfig[order[0]] << 8) | order[0];
		if (opt.refine > 0) {
			let bestScore = Infinity;
			for (let rank = 0; rank < opt.refine; rank++) {
				const code = order[rank];
				let config = bestConfig[code];
				let score = perceptual(config, code);
				for (let sweep = 0; sweep < opt.sweeps; sweep++) {
					let changed = false;
					for (let i = 0; i < 6; i++) {
						const shift = 10 - 2 * i;
						const current = (config >> shift) & 3;
						for (let q = 0; q < 4; q++) {
							if (q === current) continue;
							const candidate = (config & ~(3 << shift)) | (q << shift);
							const candidateScore = perceptual(candidate, code);
							if (candidateScore < score) {
								score = candidateScore;
								config = candidate;
								changed = true;
							}
						}
					}
					if (!changed) break;
				}
				if (score < bestScore) {
					bestScore = score;
					best = (config << 8) | code;
				}
			}
		}
		return best - 2 ** 19;
	}

	/** The forward model on the analysis grid: sRGB-encoded 0..1 triplets for a `--lqip` value. */
	function render(value) {
		const payload = value + 2 ** 19;
		const config = payload >> 8;
		const code = payload & 255;
		const out = new Float64Array(P * 3);
		for (let p = 0; p < P; p++) {
			let m = 1;
			let n = 0;
			for (let layer = 5; layer >= 0; layer--) {
				const q = (config >> (10 - 2 * layer)) & 3;
				const lm = 1 - k[q] * masks[layer][p];
				n = lm * n + off[q] * masks[layer][p];
				m *= lm;
			}
			for (let c = 0; c < 3; c++) out[p * 3 + c] = m * baseRgb[code * 3 + c] + n;
		}
		return out;
	}

	return { encode, render, options: opt, decoder: dec, tables: T, resample: (data, width, height, channels) => resample(data, width, height, channels, opt.gridW, opt.gridH) };
}

let shared = null;
/** Encodes with the default options and the shipped decoder. */
export function encodeLQIP(data, width, height, channels = 4) {
	shared ??= createEncoder();
	return shared.encode(data, width, height, channels);
}
