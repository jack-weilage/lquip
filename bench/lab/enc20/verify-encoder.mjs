// Checks that stage 1 of encoder.mjs returns the global optimum of its objective: brute force over
// all 2^20 payloads with explicitly composited M and N fields (no factorisation), on a few corpus
// images and on a synthetic image with a transparent region (weighted path).
// Usage: bun bench/lab/enc20/verify-encoder.mjs
import { loadCorpus } from "../../lib/harness.mjs";
import { createEncoder } from "./encoder.mjs";
import { loadSmall } from "./exp.mjs";

const enc = createEncoder({ refine: 0 });
const { P, masks, k, off, baseRgb } = enc.tables;
const { gridW, gridH, chromaWeight } = enc.options;

function boxResample(s) {
	// Independent, naive resampler: accumulate every source pixel into the destination by area.
	const r = new Float64Array(P), g = new Float64Array(P), b = new Float64Array(P), w = new Float64Array(P);
	const sub = 8;
	for (let y = 0; y < s.height * sub; y++) for (let x = 0; x < s.width * sub; x++) {
		const gx = Math.min(gridW - 1, Math.floor(((x + 0.5) / (s.width * sub)) * gridW));
		const gy = Math.min(gridH - 1, Math.floor(((y + 0.5) / (s.height * sub)) * gridH));
		const i = (Math.floor(y / sub) * s.width + Math.floor(x / sub)) * s.channels;
		const a = s.channels === 4 ? s.data[i + 3] / 255 : 1;
		const p = gy * gridW + gx;
		r[p] += a * s.data[i]; g[p] += a * s.data[i + 1]; b[p] += a * s.data[i + 2]; w[p] += a;
	}
	const area = (s.width * sub * s.height * sub) / P;
	for (let p = 0; p < P; p++) { if (w[p] > 0) { r[p] /= w[p] * 255; g[p] /= w[p] * 255; b[p] /= w[p] * 255; } w[p] /= area; }
	return { r, g, b, w };
}

function bruteForce(s) {
	const t = boxResample(s);
	const tY = new Float64Array(P), tCb = new Float64Array(P), tCr = new Float64Array(P);
	for (let p = 0; p < P; p++) { tY[p] = 0.299 * t.r[p] + 0.587 * t.g[p] + 0.114 * t.b[p]; tCb[p] = t.b[p] - tY[p]; tCr[p] = t.r[p] - tY[p]; }
	const M = new Float64Array(P), N = new Float64Array(P);
	let best = Infinity, arg = -1;
	const energies = new Float64Array(2 ** 20);
	for (let c = 0; c < 4096; c++) {
		M.fill(1); N.fill(0);
		for (let layer = 5; layer >= 0; layer--) {
			const q = (c >> (10 - 2 * layer)) & 3;
			for (let p = 0; p < P; p++) { const lm = 1 - k[q] * masks[layer][p]; N[p] = lm * N[p] + off[q] * masks[layer][p]; M[p] *= lm; }
		}
		for (let code = 0; code < 256; code++) {
			const br = baseRgb[code * 3], bg = baseRgb[code * 3 + 1], bb = baseRgb[code * 3 + 2];
			const by = 0.299 * br + 0.587 * bg + 0.114 * bb, bcb = bb - by, bcr = br - by;
			let e = 0;
			for (let p = 0; p < P; p++) {
				const dy = M[p] * by + N[p] - tY[p], dcb = M[p] * bcb - tCb[p], dcr = M[p] * bcr - tCr[p];
				e += t.w[p] * (dy * dy + chromaWeight * (dcb * dcb + dcr * dcr));
			}
			energies[(c << 8) | code] = e;
			if (e < best) { best = e; arg = (c << 8) | code; }
		}
	}
	return { arg, best, energies };
}

const images = await loadCorpus(["kodim04", "kodim23", "p-portrait-2", "p-wide-1"]);
const cases = [];
for (const image of images) cases.push([image.name, await loadSmall(image.path)]);
// Synthetic: a corpus image with a transparent disc and a half-transparent band.
{
	const s = await loadSmall(images[1].path);
	const data = Buffer.from(s.data);
	for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) {
		const i = (y * s.width + x) * 4;
		if (Math.hypot(x - s.width * 0.3, y - s.height * 0.4) < s.height * 0.3) data[i + 3] = 0;
		else if (x > s.width * 0.8) data[i + 3] = 128;
	}
	cases.push(["kodim23+alpha", { ...s, data }]);
	cases.push(["fully transparent", { ...s, data: Buffer.alloc(s.data.length) }]);
	cases.push(["1x1 red", { data: Buffer.from([255, 0, 0, 255]), width: 1, height: 1, channels: 4 }]);
	cases.push(["3ch 5x3 noise", { data: Buffer.from(Array.from({ length: 45 }, (_, i) => (i * 97) % 256)), width: 5, height: 3, channels: 3 }]);
}
for (const [name, s] of cases) {
	const got = enc.encode(s.data, s.width, s.height, s.channels) + 2 ** 19;
	if (name === "fully transparent") { console.log(`${name}: payload ${got - 2 ** 19} (no brute force: nothing visible)`); continue; }
	const t0 = performance.now();
	const bf = bruteForce(s);
	const rank = bf.energies.reduce((n, e) => n + (e < bf.energies[got] - 1e-12 ? 1 : 0), 0);
	console.log(`${name.padEnd(18)} encoder ${got}  brute force ${bf.arg}  ${got === bf.arg ? "MATCH" : "MISMATCH"}  encoder's payload ranks #${rank + 1} of 2^20, energy ${bf.energies[got].toFixed(6)} vs optimum ${bf.best.toFixed(6)}  (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
}
