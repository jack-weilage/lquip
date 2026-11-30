// e01: numerical estimate of the "font carrier": 1 char = 1 cell from a 90-colour trained palette, blur sigma s cells,
// encoder = ICM on the true dE metric. Reports model dE on the corpus for several cell budgets.
import { writeFileSync } from "node:fs";
import { cellMeans, deltaE, gridFor, icm, kmeans, listCorpus, listTrain, loadTarget, nearest, renderCells } from "./sandbox.mjs";
const K = Number(process.argv[2] ?? 90);
export const pickW = (target, N) => Math.max(2, Math.round(Math.sqrt(N * target.renderW / target.renderH)));
const train = [];
for (const t of await listTrain(500)) train.push(await loadTarget(t.path));
const samples = [];
for (const t of train) for (const W of [6]) samples.push(...cellMeans(gridFor(t, W, 0.5), t));
console.log("palette samples", samples.length);
const palette = kmeans(samples, K, 30);
writeFileSync(new URL(`./palette-${K}.json`, import.meta.url), JSON.stringify(palette.map((c) => c.map((v) => Math.round(v * 255)))));
const pal8 = palette.map((c) => c.map((v) => Math.round(v * 255) / 255));
const corpus = [];
for (const c of await listCorpus()) corpus.push({ ...c, t: await loadTarget(c.path) });
for (const N of [12, 24, 48, 96]) for (const s of [0.5, 0.6]) {
	let sum = 0, sum0 = 0, cells = 0, sumMean = 0;
	const t0 = performance.now();
	for (const { t } of corpus) {
		const grid = gridFor(t, pickW(t, N), s);
		const means = cellMeans(grid, t);
		const init = means.map((c) => nearest(pal8, c));
		sum0 += deltaE(renderCells(grid, init.map((k) => pal8[k]), t), t);
		sumMean += deltaE(renderCells(grid, means, t), t);
		const { render, idx } = icm(grid, t, pal8, init);
		sum += deltaE(render, t); cells += idx.length;
	}
	const n = corpus.length;
	console.log(`N~${N} s=${s}: cells ${(cells / n).toFixed(1)}  dE unquantised-means ${(sumMean / n).toFixed(2)}  nearest-palette ${(sum0 / n).toFixed(2)}  ICM ${(sum / n).toFixed(2)}  (${((performance.now() - t0) / n).toFixed(0)} ms/img)`);
}
