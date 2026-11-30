// Inline radial-gradient blob grids in the style of MarcinDudekDev/img2gradient ("Grid" mode):
// one `radial-gradient(RX% RY% at X% Y%, #c, #c00)` per cell over a flat background-color, blob
// radius = overlap / n of the box, plain two-stop (linear alpha) falloff, row-major first = on top.
// With geometry fixed, the alpha-over composite is LINEAR in the blob colours, so the colours can be
// solved so that the composite (not the individual blobs) matches the photo. img2gradient uses SART;
// this is an equivalent projected Gauss-Seidel least-squares solve written from the README description.
import { hexColor } from "./lib.mjs";

/** weights[k][i]: contribution of blob k (and the base, last) to pixel i. */
export function blobWeights(width, height, cols, rows, overlap) {
	const count = width * height;
	const n = cols * rows;
	const rx = overlap / cols;
	const ry = overlap / rows;
	const weights = Array.from({ length: n + 1 }, () => new Float64Array(count));
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = y * width + x;
			let through = 1; // transmittance of everything painted above
			for (let k = 0; k < n; k++) {
				const cx = ((k % cols) + 0.5) / cols;
				const cy = (Math.floor(k / cols) + 0.5) / rows;
				const d = Math.hypot(((x + 0.5) / width - cx) / rx, ((y + 0.5) / height - cy) / ry);
				const alpha = Math.max(0, 1 - d);
				weights[k][i] = through * alpha;
				through *= 1 - alpha;
			}
			weights[n][i] = through;
		}
	}
	return weights;
}

/** Solves colours (sRGB 0..1, clamped) so that sum_k w_k c_k ~= target.rgb. Returns [[r,g,b] x (n+1)]. */
export function solveColours(target, weights, { iterations = 60, compensate = true } = {}) {
	const count = target.width * target.height;
	const n = weights.length;
	const colours = [];
	// Naive start: weighted average of the pixels each blob covers.
	for (let k = 0; k < n; k++) {
		const sum = [0, 0, 0];
		let total = 0;
		for (let i = 0; i < count; i++) {
			const w = weights[k][i];
			total += w;
			for (let c = 0; c < 3; c++) sum[c] += w * target.rgb[i * 3 + c];
		}
		colours.push(total > 0 ? sum.map((v) => v / total) : [0.5, 0.5, 0.5]);
	}
	if (!compensate) return colours;
	const norms = weights.map((w) => w.reduce((s, v) => s + v * v, 0));
	const residual = new Float64Array(count * 3);
	for (let i = 0; i < count; i++) {
		for (let c = 0; c < 3; c++) {
			let v = -target.rgb[i * 3 + c];
			for (let k = 0; k < n; k++) v += weights[k][i] * colours[k][c];
			residual[i * 3 + c] = v;
		}
	}
	for (let it = 0; it < iterations; it++) {
		for (let k = 0; k < n; k++) {
			if (norms[k] < 1e-9) continue;
			for (let c = 0; c < 3; c++) {
				let grad = 0;
				for (let i = 0; i < count; i++) grad += weights[k][i] * residual[i * 3 + c];
				const next = Math.min(1, Math.max(0, colours[k][c] - grad / norms[k]));
				const delta = next - colours[k][c];
				if (delta !== 0) {
					for (let i = 0; i < count; i++) residual[i * 3 + c] += weights[k][i] * delta;
					colours[k][c] = next;
				}
			}
		}
	}
	return colours;
}

const pct = (v) => `${+(v * 100).toFixed(1)}%`;

/** Full inline `background` declaration for an image. */
export function blobGridStyle(target, cols, rows, overlap, options) {
	const weights = blobWeights(target.width, target.height, cols, rows, overlap);
	const colours = solveColours(target, weights, options);
	const hex = colours.map((c) => hexColor(c[0] * 255, c[1] * 255, c[2] * 255));
	const layers = [];
	for (let k = 0; k < cols * rows; k++) {
		const end = hex[k].length === 4 ? `${hex[k]}0` : `${hex[k]}00`;
		layers.push(`radial-gradient(${pct(overlap / cols)} ${pct(overlap / rows)} at ${pct(((k % cols) + 0.5) / cols)} ${pct((Math.floor(k / cols) + 0.5) / rows)},${hex[k]},${end})`);
	}
	return { style: `background:${layers.join(",")},${hex[cols * rows]}`, colours };
}
