// e06: product code (grey patches x coarse tint, multiplied) vs joint colour patches at equal bytes. Model dE.
// usage: node e06-product.mjs <sigmaY> <sigmaT> <div> <N list>
import { corpusTargets } from "./codec.mjs";
import { encodeProduct, trainProduct } from "./product.mjs";
const [sy = "0.85", st = "0.6", div = "2", Nlist = "4,9,16,25,36,64,100,169"] = process.argv.slice(2);
const opts = { bw: 3, bh: 2, sigmaY: Number(sy), sigmaT: Number(st), div: Number(div) };
const t0 = performance.now();
const tp = await trainProduct(opts);
const books = { ybook: tp.ybook.map((e) => e.map((v) => v / 255)), tints: tp.tints.map((e) => e.map((v) => v / 255)) };
const out = [];
for (const N of Nlist.split(",").map(Number)) {
	let sum = 0, ych = 0, tch = 0, n = 0;
	for (const { t } of await corpusTargets()) { const r = encodeProduct(t, N, books, opts); sum += r.dE; ych += r.g.Ws * r.g.Hs; tch += r.g.Wt * r.g.Ht; n++; }
	out.push(`N${N}: dE ${(sum / n).toFixed(3)} (${(ych / n).toFixed(1)}+${(tch / n).toFixed(1)} chars = ${((ych + tch) / n + 9).toFixed(1)} B with two attributes)`);
}
console.log(`product sigmaY ${sy} sigmaT ${st} div ${div}: ${out.join(" | ")} | ${((performance.now() - t0) / 1000).toFixed(0)}s`);
