// t-quant.mjs: how do the primitives' KERNELS tolerate coarse colour quantisation? (JS forward models, validated
// against Chromium by validate.mjs; scored with the harness metrics on the model prediction.)
// For each kernel: LS-solve -> round to L levels per sRGB channel -> 3 sweeps of discrete coordinate descent.
import sharp from "sharp";
import { loadCorpus, score } from "../../lib/harness.mjs";
import { blobOver, boxGauss1D, dims, hat1D, loadPx, piecewise, predict, separable } from "./lib.mjs";

const G = (() => { const s = []; for (let i = 0; i <= 8; i++) { const p = i / 8; s.push([p, (Math.exp(-4.5 * p * p) - Math.exp(-4.5)) / (1 - Math.exp(-4.5))]); } return s; })();
const [W, H] = (process.argv[2] ?? "6x4").split("x").map(Number);
const KERNELS = {
	"cells (NN)": (c, r) => ({ K: c * r, w: separable(c, r, boxGauss1D(c, 0.001), boxGauss1D(r, 0.001)) }),
	"bilinear hats": (c, r) => ({ K: c * r, w: separable(c, r, hat1D(c), hat1D(r)) }),
	"box*gauss s=.35": (c, r) => ({ K: c * r, w: separable(c, r, boxGauss1D(c, 0.35), boxGauss1D(r, 0.35)) }),
	"box*gauss s=.5": (c, r) => ({ K: c * r, w: separable(c, r, boxGauss1D(c, 0.5), boxGauss1D(r, 0.5)) }),
	"box*gauss s=.7": (c, r) => ({ K: c * r, w: separable(c, r, boxGauss1D(c, 0.7), boxGauss1D(r, 0.7)) }),
	"blob cone R1.7 over": (c, r) => ({ K: c * r + 1, w: blobOver(c, r, 1.7, piecewise([[0, 1], [1, 0]])) }),
	"blob gauss R1.7 over": (c, r) => ({ K: c * r + 1, w: blobOver(c, r, 1.7, piecewise(G)) }),
};
function fit(px, K, weights, levels) {
	const n = px.w * px.h;
	const A = Array.from({ length: K }, () => new Float64Array(K));
	const b = Array.from({ length: K }, () => new Float64Array(3));
	for (let i = 0; i < n; i++) {
		const w = weights(((i % px.w) + 0.5) / px.w, (Math.floor(i / px.w) + 0.5) / px.h);
		for (let p = 0; p < K; p++) { if (!w[p]) continue; for (let q = 0; q < K; q++) A[p][q] += w[p] * w[q]; for (let ch = 0; ch < 3; ch++) b[p][ch] += w[p] * px.data[i * 3 + ch]; }
	}
	for (let p = 0; p < K; p++) { A[p][p] += 1e-4 * n; for (let ch = 0; ch < 3; ch++) b[p][ch] += 1e-4 * n * 128; }
	const c = Array.from({ length: K }, () => [128, 128, 128]);
	const q = (v) => (levels ? Math.round((Math.max(0, Math.min(255, v)) / 255) * (levels - 1)) * (255 / (levels - 1)) : Math.max(0, Math.min(255, v)));
	for (let it = 0; it < 200; it++) for (let p = 0; p < K; p++) for (let ch = 0; ch < 3; ch++) { let s = b[p][ch]; for (let k = 0; k < K; k++) if (k !== p) s -= A[p][k] * c[k][ch]; c[p][ch] = Math.max(0, Math.min(255, s / A[p][p])); }
	if (!levels) return { naive: c, cd: c };
	const naive = c.map((v) => v.map(q));
	const cd = naive.map((v) => [...v]);
	for (let it = 0; it < 4; it++) for (let p = 0; p < K; p++) for (let ch = 0; ch < 3; ch++) { let s = b[p][ch]; for (let k = 0; k < K; k++) if (k !== p) s -= A[p][k] * cd[k][ch]; cd[p][ch] = q(s / A[p][p]); }
	return { naive, cd };
}
const images = await loadCorpus();
const LEVELS = [0, 16, 8, 4];
console.log(`grid ${W}x${H}; columns: unquantised | 16 levels/ch naive, CD | 8 levels naive, CD | 4 levels naive, CD   (mean dE over 48 images)`);
for (const [name, mk] of Object.entries(KERNELS)) {
	const sums = {};
	for (const im of images) {
		const px = await loadPx(sharp, im.path, 48);
		const [c, r] = dims(px.portrait, W, H);
		const { K, w } = mk(c, r);
		const pw = Math.round(im.renderWidth / 3), ph = Math.round(im.renderHeight / 3);
		for (const L of LEVELS) {
			const f = fit(px, K, w, L);
			for (const kind of L ? ["naive", "cd"] : ["cd"]) {
				const png = await sharp(predict(pw, ph, K, w, f[kind]), { raw: { width: pw, height: ph, channels: 3 } }).png().toBuffer();
				const s = await score(im, png);
				sums[`${L}${kind}`] = (sums[`${L}${kind}`] ?? 0) + s.dE / images.length;
			}
		}
	}
	console.log(`${name.padEnd(22)} ${sums["0cd"].toFixed(2)} | ${sums["16naive"].toFixed(2)} ${sums["16cd"].toFixed(2)} | ${sums["8naive"].toFixed(2)} ${sums["8cd"].toFixed(2)} | ${sums["4naive"].toFixed(2)} ${sums["4cd"].toFixed(2)}`);
}
