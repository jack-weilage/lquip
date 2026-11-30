// E12: portrait images with a basis trained on landscape crops: transpose the basis (long axis <-> u)
// or stretch it (keep x/y roles)? Evaluated on corpus portraits and on held-out portrait crops.
import { fmt, loadCorpus, loadTrain } from "./lib.mjs";
import { buildCodec, evalCodec, trainDct } from "./rd.mjs";
const rows = await trainDct();
const corpus = (await loadCorpus()).filter((i) => i.portrait);
const trainp = await loadTrain("trainp");
console.log(corpus.length, "corpus portraits;", trainp.length, "picsum portrait crops");
for (const kind of ["pca", "dct"]) for (const B of [20, 48, 96]) for (const transpose of [true, false]) {
	const codec = buildCodec(kind, rows, B, { chromaWeight: 2, modelOpts: { transpose } });
	console.log(`${kind} ${B}b ${transpose ? "transpose" : "stretch  "} | corpus-portraits ${fmt(evalCodec(codec, corpus, { mode: "cd1" }))} | picsum-portraits ${fmt(evalCodec(codec, trainp, { mode: "cd1" }))}`);
}
