// e04: codebook refinement in the loop (generalised Lloyd through the blur model). Start from the k-means book,
// ICM-encode the training images, move every codeword sub-cell colour along the L2 gradient of the residual it is
// responsible for, repeat. Reports corpus model dE after each iteration and writes book-<shape>-N<N>-s<S>-r<i>.json.
// usage: node e04-refine.mjs 3x2 24 0.5 [iters=3] [trainImages=400]
import { readFileSync, writeFileSync } from "node:fs";
import { listCorpus, listTrain, loadTarget } from "./sandbox.mjs";
import { blockGrid, blockVectors, icmSym, nearestEntry } from "./sym.mjs";
const [shape, Ns, Ss, itersS = "3", trainS = "400"] = process.argv.slice(2);
const [bw, bh] = shape.split("x").map(Number), N = Number(Ns), S = Number(Ss), nSub = bw * bh;
let book = JSON.parse(readFileSync(new URL(`./book-${shape}-N${N}-s${S}.json`, import.meta.url), "utf8")).map((e) => e.map((c) => c.map((v) => v / 255)));
const train = [];
for (const t of await listTrain(Number(trainS))) train.push(await loadTarget(t.path));
const corpus = [];
for (const c of await listCorpus()) corpus.push(await loadTarget(c.path));
const evalCorpus = () => { let s = 0; for (const t of corpus) { const g = blockGrid(t, N, bw, bh, S); s += icmSym(g, t, book, blockVectors(g, t).map((v) => nearestEntry(book, v))).dE; } return s / corpus.length; };
console.log(`${shape} N${N} s${S}: start corpus dE ${evalCorpus().toFixed(3)}`);
for (let it = 1; it <= Number(itersS); it++) {
	const num = book.map(() => Array.from({ length: nSub }, () => [0, 0, 0])), den = book.map(() => new Float64Array(nSub));
	let trainDE = 0;
	for (const t of train) {
		const g = blockGrid(t, N, bw, bh, S);
		const r = icmSym(g, t, book, blockVectors(g, t).map((v) => nearestEntry(book, v)));
		trainDE += r.dE;
		r.idx.forEach((k, sI) => {
			const { ps, ws } = r.regs[sI];
			for (let n = 0; n < ps.length; n++) { const p = ps[n] * 3; for (let q = 0; q < nSub; q++) { const w = ws[n][q]; den[k][q] += w * w; for (let c = 0; c < 3; c++) num[k][q][c] += w * (t.rgb[p + c] - r.render[p + c]); } }
		});
	}
	book = book.map((e, k) => e.map((col, q) => col.map((v, c) => Math.round(Math.min(1, Math.max(0, v + (den[k][q] > 1e-6 ? (0.7 * num[k][q][c]) / den[k][q] : 0))) * 255) / 255)));
	writeFileSync(new URL(`./book-${shape}-N${N}-s${S}-r${it}.json`, import.meta.url), JSON.stringify(book.map((e) => e.map((c) => c.map((v) => Math.round(v * 255))))));
	console.log(`iter ${it}: train dE (before update) ${(trainDE / train.length).toFixed(3)}  corpus dE (after update) ${evalCorpus().toFixed(3)}`);
}
