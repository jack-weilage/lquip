// e02: at an equal number of characters, is a char better spent on 1 cell (90-colour palette), a 2x1 pair of cells,
// a 1x2 pair, or a 2x2 block (vector codebooks of 90 block patterns)? Model dE on the corpus.
import { writeFileSync } from "node:fs";
import { listCorpus, listTrain, loadTarget } from "./sandbox.mjs";
import { blockGrid, blockVectors, codebookRgb, icmSym, kmeansVec, nearestEntry } from "./sym.mjs";
const K = 90, S = Number(process.argv[2] ?? 0.5);
const shapes = (process.argv[3] ?? "1x1,2x1,2x2").split(",").map((s) => s.split("x").map(Number));
const Ns = (process.argv[4] ?? "12,24").split(",").map(Number);
const train = [];
for (const t of await listTrain(700)) train.push(await loadTarget(t.path));
const corpus = [];
for (const c of await listCorpus()) corpus.push({ ...c, t: await loadTarget(c.path) });
for (const [bw, bh] of shapes) {
	for (const N of Ns) {
		const vecs = [];
		for (const t of train) vecs.push(...blockVectors(blockGrid(t, N, bw, bh, S), t));
		const book = codebookRgb(kmeansVec(vecs, K, 20));
		writeFileSync(new URL(`./book-${bw}x${bh}-N${N}-s${S}.json`, import.meta.url), JSON.stringify(book.map((e) => e.map((c) => c.map((v) => Math.round(v * 255))))));
		let sum = 0, chars = 0, cells = 0;
		const t0 = performance.now();
		for (const { t } of corpus) {
			const g = blockGrid(t, N, bw, bh, S);
			const init = blockVectors(g, t).map((v) => nearestEntry(book, v));
			const r = icmSym(g, t, book, init);
			sum += r.dE; chars += g.Ws * g.Hs; cells += g.W * g.H;
		}
		const n = corpus.length;
		console.log(`block ${bw}x${bh} N~${N} s=${S}: chars ${(chars / n).toFixed(1)} cells ${(cells / n).toFixed(1)} train ${vecs.length}  model dE ${(sum / n).toFixed(2)}  (${((performance.now() - t0) / n).toFixed(0)} ms/img)`);
	}
}
