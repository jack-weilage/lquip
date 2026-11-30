// E16: mixed-radix allocation: coefficients may have any number of levels (3, 5, 6, ...), not only
// powers of two; the payload is one big mixed-radix integer (CSS unpacks with mod(round(down, n / k), m)).
// Budget is given in bits (log2 of the number of states).
import { aggregate, encodeQuant, fmt, lloyd, loadCorpus, quantMse, scoreCoefs } from "./lib.mjs";
import { modelFor, pool, projectTrain, trainDct } from "./rd.mjs";
const images = await loadCorpus();
const rows = await trainDct();
const kind = "pca";
const cand = pool(kind, 100);
const coefs = projectTrain(rows, kind, cand);
const LADDER = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 20, 24, 32, 48, 64];
const tables = cand.map((_, k) => LADDER.map((n) => lloyd(coefs.map((c) => c[k]), n)));
const dist = cand.map((_, k) => tables[k].map((lv) => quantMse(coefs.map((c) => c[k]), lv)));
const w = cand.map((s) => (s.c === 0 ? 1 : 2));
function alloc(budgetBits, ladderFilter = () => true) {
	const idx = new Int32Array(cand.length);
	let used = 0;
	for (;;) {
		let best = null;
		for (let k = 0; k < cand.length; k++) {
			let j = idx[k] + 1;
			while (j < LADDER.length && !ladderFilter(LADDER[j])) j++;
			if (j >= LADDER.length) continue;
			const cost = Math.log2(LADDER[j] / LADDER[idx[k]]);
			if (used + cost > budgetBits + 1e-9) continue;
			const gain = ((dist[k][idx[k]] - dist[k][j]) * w[k]) / cost;
			if (!best || gain > best.gain) best = { gain, k, j, cost };
		}
		if (!best) break;
		idx[best.k] = best.j;
		used += best.cost;
	}
	const sel = [], levels = [], counts = [];
	cand.forEach((s, k) => { if (idx[k]) { sel.push(s); levels.push(tables[k][idx[k]]); counts.push(LADDER[idx[k]]); } });
	return { sel, levels, counts, used, model: modelFor(kind, sel) };
}
const pow2 = (n) => Number.isInteger(Math.log2(n));
for (const [label, B] of [["20 bits", 20], ["6 decimal digits", Math.log2(1e6)], ["7 decimal digits", Math.log2(1e7)], ["32 bits", 32], ["10 decimal digits", Math.log2(1e10)], ["48 bits", 48], ["64 bits", 64]]) {
	for (const [name, filter] of [["binary", pow2], ["mixed ", () => true]]) {
		const c = alloc(B, filter);
		const res = aggregate(images.map((img) => scoreCoefs(c.model, img, encodeQuant(c.model.build(img.w32, img.h32, img.portrait), img.lab32, c.levels, { mode: "cd1" }).coefs)));
		console.log(`${label.padEnd(17)} ${name} used ${c.used.toFixed(2)}b K=${c.sel.length} | ${fmt(res)} | levels ${c.sel.map((s, i) => "Lab"[s.c] + c.counts[i]).join(" ")}`);
	}
}
