// E10: texture-compression style codec (BC1/ASTC idea): two quantised endpoint colours + an
// n-level interpolation weight per node of a low-res grid, bilinear upscale of the weights.
// node colour = mix(c0, c1, w/(n-1)) in Oklab  ->  CSS: color-mix(in oklab, c0, c1 calc(w/3*100%)).
import { aggregate, fastScore, fitLS, fmt, gridSet, l1Cost, labPlanarToRgb, lloyd, loadCorpus, loadTrain, uniformLevelsIncl } from "./lib.mjs";

/**
 * spec: { nx, ny, wBits, eBits: [L,a,b] bits per endpoint component, kernel }
 * Endpoint level tables: uniform inclusive ranges (simple to decode in CSS).
 */
export const RANGES = { L: [0.1, 0.98], a: [-0.11, 0.13], b: [-0.13, 0.15] };
export function endpointLevels(eBits, ranges = RANGES) {
	return [uniformLevelsIncl(...ranges.L, 1 << eBits[0]), uniformLevelsIncl(...ranges.a, 1 << eBits[1]), uniformLevelsIncl(...ranges.b, 1 << eBits[2])];
}
export function bcBits(spec) {
	return spec.nx * spec.ny * spec.wBits + 2 * (spec.eBits[0] + spec.eBits[1] + spec.eBits[2]);
}
function nodeImages(spec, w, h, portrait) {
	return gridSet(spec.nx, spec.ny, spec.kernel ?? "lin")(w, h, portrait);
}
export function bcReconstruct(spec, enc, w, h, portrait) {
	const nodes = nodeImages(spec, w, h, portrait);
	const P = w * h;
	const out = new Float64Array(3 * P);
	const nl = (1 << spec.wBits) - 1;
	const f = new Float64Array(P);
	enc.w.forEach((wi, i) => {
		if (wi) for (let p = 0; p < P; p++) f[p] += (wi / nl) * nodes[i][p];
	});
	for (let c = 0; c < 3; c++) for (let p = 0; p < P; p++) out[c * P + p] = enc.c0[c] + f[p] * (enc.c1[c] - enc.c0[c]);
	return out;
}
export function bcEncode(spec, lab, w, h, portrait, { joint = true, levels = endpointLevels(spec.eBits) } = {}) {
	const nodes = nodeImages(spec, w, h, portrait);
	const n = nodes.length;
	const P = w * h;
	const nl = (1 << spec.wBits) - 1;
	const cost = (enc) => {
		const r = bcReconstruct(spec, enc, w, h, portrait);
		for (let i = 0; i < r.length; i++) r[i] = lab[i] - r[i];
		return l1Cost(r);
	};
	// LS node colours, then principal axis of the node colours -> initial endpoints and weights
	const built = { K: 3 * n, P, mean: null, Phi: [], planes: [] };
	for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) {
		const v = new Float64Array(3 * P);
		v.set(nodes[i], c * P);
		built.Phi.push(v);
		built.planes.push([c]);
	}
	const nc = fitLS(built, lab);
	const col = (i) => [nc[i], nc[n + i], nc[2 * n + i]];
	const mean = [0, 1, 2].map((c) => { let s = 0; for (let i = 0; i < n; i++) s += nc[c * n + i] / n; return s; });
	// power iteration for the principal axis
	let axis = [1, 0, 0];
	for (let it = 0; it < 30; it++) {
		const next = [0, 0, 0];
		for (let i = 0; i < n; i++) {
			const d = col(i).map((v, c) => v - mean[c]);
			const dot = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
			for (let c = 0; c < 3; c++) next[c] += dot * d[c];
		}
		const norm = Math.hypot(...next) || 1;
		axis = next.map((v) => v / norm);
	}
	if (axis[0] < 0) axis = axis.map((v) => -v);
	const proj = Array.from({ length: n }, (_, i) => col(i).reduce((a, v, c) => a + (v - mean[c]) * axis[c], 0));
	const lo = Math.min(...proj), hi = Math.max(...proj);
	const q = (v, lv) => { let b = 0; for (let i = 1; i < lv.length; i++) if (Math.abs(lv[i] - v) < Math.abs(lv[b] - v)) b = i; return b; };
	const e0 = [0, 1, 2].map((c) => q(mean[c] + lo * axis[c], levels[c]));
	const e1 = [0, 1, 2].map((c) => q(mean[c] + hi * axis[c], levels[c]));
	const mk = (i0, i1, wv) => ({ i0, i1, w: wv, c0: i0.map((i, c) => levels[c][i]), c1: i1.map((i, c) => levels[c][i]) });
	let enc = mk(e0, e1, proj.map((p) => Math.round(((p - lo) / (hi - lo + 1e-9)) * nl)));
	if (!joint) return enc;
	let best = cost(enc);
	for (let sweep = 0; sweep < 8; sweep++) {
		let changed = false;
		// weights
		for (let i = 0; i < n; i++) {
			const keep = enc.w[i];
			let bv = keep;
			for (let v = 0; v <= nl; v++) {
				if (v === keep) continue;
				enc.w[i] = v;
				const c = cost(enc);
				if (c < best - 1e-10) { best = c; bv = v; }
			}
			enc.w[i] = bv;
			if (bv !== keep) changed = true;
		}
		// endpoints
		for (const key of ["i0", "i1"]) for (let c = 0; c < 3; c++) {
			const keep = enc[key][c];
			let bv = keep;
			for (let v = 0; v < levels[c].length; v++) {
				if (v === keep) continue;
				enc[key][c] = v;
				const trial = mk(enc.i0, enc.i1, enc.w);
				const cc = cost(trial);
				if (cc < best - 1e-10) { best = cc; bv = v; }
			}
			enc[key][c] = bv;
			enc = mk(enc.i0, enc.i1, enc.w);
			if (bv !== keep) changed = true;
		}
		if (!changed) break;
	}
	return enc;
}
export function bcScore(spec, img, opts) {
	const enc = bcEncode(spec, img.lab32, img.w32, img.h32, img.portrait, opts);
	return fastScore(img, labPlanarToRgb(bcReconstruct(spec, enc, img.w32, img.h32, img.portrait)), labPlanarToRgb(bcReconstruct(spec, enc, img.w64, img.h64, img.portrait)));
}

if (import.meta.main) {
	const images = await loadCorpus();
	const specs = [
		{ nx: 2, ny: 2, wBits: 1, eBits: [3, 2, 3] }, // 20
		{ nx: 2, ny: 2, wBits: 2, eBits: [3, 1, 2] }, // 20
		{ nx: 3, ny: 2, wBits: 1, eBits: [3, 2, 2] }, // 20
		{ nx: 3, ny: 2, wBits: 2, eBits: [4, 3, 3] }, // 32
		{ nx: 4, ny: 3, wBits: 1, eBits: [4, 3, 3] }, // 32
		{ nx: 3, ny: 3, wBits: 2, eBits: [3, 2, 2] }, // 32
		{ nx: 4, ny: 3, wBits: 2, eBits: [5, 3, 4] }, // 48
		{ nx: 4, ny: 3, wBits: 2, eBits: [4, 4, 4] }, // 48
		{ nx: 5, ny: 3, wBits: 2, eBits: [3, 3, 3] }, // 48
		{ nx: 5, ny: 4, wBits: 2, eBits: [5, 3, 4] }, // 64
		{ nx: 4, ny: 3, wBits: 3, eBits: [5, 4, 5] }, // 64
		{ nx: 6, ny: 4, wBits: 2, eBits: [4, 3, 3] }, // 68
		{ nx: 6, ny: 4, wBits: 3, eBits: [5, 3, 4] }, // 96
		{ nx: 6, ny: 6, wBits: 2, eBits: [5, 3, 4] }, // 96
		{ nx: 7, ny: 5, wBits: 2, eBits: [5, 4, 4] }, // 96
		{ nx: 8, ny: 6, wBits: 2, eBits: [6, 5, 5] }, // 128
		{ nx: 7, ny: 5, wBits: 3, eBits: [5, 3, 4] }, // 129
	];
	const only = process.argv[2]?.split(",").map(Number);
	for (const spec of specs) {
		const bits = bcBits(spec);
		if (only && !only.includes(bits)) continue;
		const a = aggregate(images.map((img) => bcScore(spec, img, { joint: false })));
		const b = aggregate(images.map((img) => bcScore(spec, img)));
		console.log(`${String(bits).padStart(3)}b endpoints ${spec.eBits.join("/")} ×2 + ${spec.nx}x${spec.ny}@${spec.wBits} | independent ${fmt(a)} | joint ${fmt(b)}`);
	}
	void loadTrain; void lloyd;
}
