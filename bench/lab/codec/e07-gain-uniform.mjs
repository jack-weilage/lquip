// E07: (a) optimal *uniform* (midrise, symmetric) quantisers vs Lloyd-Max, (b) per-image adaptive
// gain for the AC coefficients (BlurHash's "max AC" idea) at a cost of g bits.
import { aggregate, allocate, encodeQuant, fmt, lloyd, loadCorpus, quantMse, scoreCoefs, trainQuantisers } from "./lib.mjs";
import { describe, modelFor, pool, projectTrain, trainDct } from "./rd.mjs";

const images = await loadCorpus();
const rows = await trainDct();
const kind = process.argv[3] ?? "pca";
const budgets = (process.argv[2] ?? "20,32,48,64,96,128").split(",").map(Number);
const cand = pool(kind, 80);
const coefs = projectTrain(rows, kind, cand);
const K = cand.length;
const isDc = (s) => (kind === "dct" ? s.d === 0 : s.k === 0);
const chromaWeight = 2;
const weights = cand.map((s) => (s.c === 0 ? 1 : chromaWeight));

/** Best symmetric midrise uniform quantiser: levels (i - (n-1)/2) * step + centre. */
function uniformOpt(samples, n) {
	const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
	if (n === 1) return { levels: Float64Array.of(mean), step: 0, centre: mean };
	const sd = Math.sqrt(samples.reduce((a, b) => a + (b - mean) ** 2, 0) / samples.length);
	let best;
	for (let f = 0.1; f < 2.5; f += 0.02) {
		const step = f * sd;
		const levels = Float64Array.from({ length: n }, (_, i) => mean + (i - (n - 1) / 2) * step);
		const d = quantMse(samples, levels);
		if (!best || d < best.d) best = { d, levels, step, centre: mean };
	}
	return best;
}
function finish(tables, dist, B, reserve = 0) {
	const bits = allocate(dist, weights, B - reserve, 6);
	const sel = [], levels = [], selBits = [];
	cand.forEach((s, k) => {
		if (bits[k] > 0) {
			sel.push(s);
			levels.push(tables[k][bits[k]]);
			selBits.push(bits[k]);
		}
	});
	return { kind, sel, levels, bits: selBits, model: modelFor(kind, sel) };
}
const evalFixed = (codec) => aggregate(images.map((img) => {
	const built = codec.model.build(img.w32, img.h32, img.portrait);
	return scoreCoefs(codec.model, img, encodeQuant(built, img.lab32, codec.levels, { mode: "cd1" }).coefs);
}));

// ---- Lloyd vs optimal uniform
const lm = trainQuantisers(coefs, K, 6);
const un = { tables: [], dist: [] };
for (let k = 0; k < K; k++) {
	const samples = coefs.map((c) => c[k]);
	const t = [], d = [];
	for (let b = 0; b <= 6; b++) {
		const u = uniformOpt(samples, 1 << b);
		t.push(u.levels);
		d.push(quantMse(samples, u.levels));
	}
	un.tables.push(t);
	un.dist.push(d);
}
// ---- gain-adaptive: normalise each image's AC coefficients by its own contrast
const sigma = cand.map((_, k) => Math.sqrt(coefs.reduce((a, c) => a + c[k] * c[k], 0) / coefs.length));
const acIdx = cand.map((s, k) => (isDc(s) ? -1 : k)).filter((k) => k >= 0);
const gainRef = acIdx.filter((k) => cand[k].c === 0).slice(0, 12); // contrast measured on the first 12 luma AC comps
const contrast = (c) => Math.sqrt(gainRef.reduce((a, k) => a + (c[k] / sigma[k]) ** 2, 0) / gainRef.length);
const s = coefs.map(contrast);
const norm = coefs.map((c, i) => c.map((v, k) => (isDc(cand[k]) ? v : v / Math.max(0.15, s[i]))));
const gm = trainQuantisers(norm, K, 6);
// distortion in original units: scale normalised AC distortion by mean s²
const ms2 = s.reduce((a, v) => a + v * v, 0) / s.length;
const gdist = gm.dist.map((d, k) => (isDc(cand[k]) ? d : d.map((v) => v * ms2)));

for (const B of budgets) {
	const a = finish(lm.tables, lm.dist, B);
	console.log(`${kind} ${B}b lloyd        | ${fmt(evalFixed(a))} | K=${a.sel.length} ${describe(a)}`);
	const u = finish(un.tables, un.dist, B);
	console.log(`${kind} ${B}b uniform-opt  | ${fmt(evalFixed(u))} | K=${u.sel.length} ${describe(u)}`);
	for (const g of [1, 2, 3]) {
		const gl = lloyd(s.map((v) => Math.log(Math.max(0.15, v))), 1 << g).map(Math.exp);
		const codec = finish(gm.tables, gdist, B, g);
		const res = aggregate(images.map((img) => {
			const built = codec.model.build(img.w32, img.h32, img.portrait);
			let best;
			for (const gain of gl) {
				const levels = codec.levels.map((lv, i) => (isDc(codec.sel[i]) ? lv : lv.map((v) => v * gain)));
				const e = encodeQuant(built, img.lab32, levels, { mode: "cd1" });
				if (!best || e.cost < best.cost) best = e;
			}
			return scoreCoefs(codec.model, img, best.coefs);
		}));
		console.log(`${kind} ${B}b gain@${g}b      | ${fmt(res)} | K=${codec.sel.length} ${describe(codec)} gains ${Array.from(gl, (v) => v.toFixed(2)).join(",")}`);
	}
}
