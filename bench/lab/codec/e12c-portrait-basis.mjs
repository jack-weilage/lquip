// E12c: a portrait-specific basis (trained on portrait crops) vs the landscape basis stretched.
import { loadBasis } from "./bases.mjs";
import { fmt, loadCorpus, loadTrain } from "./lib.mjs";
import { buildCodec, evalCodec, trainDct } from "./rd.mjs";
const pb = await loadBasis("basis-portrait.json");
const rowsL = await trainDct();
const rowsP = await trainDct("trainp", true, pb);
const corpus = (await loadCorpus()).filter((i) => i.portrait);
const landTrainSubset = (await loadTrain("train", { limit: 120 }));
for (const kind of ["pca", "dct"]) for (const B of [20, 48, 96]) {
	const a = buildCodec(kind, rowsL, B, { chromaWeight: 2 });
	const b = buildCodec(kind, rowsP, B, { chromaWeight: 2, basis: pb });
	console.log(`${kind} ${B}b corpus portraits | landscape basis stretched ${fmt(evalCodec(a, corpus, { mode: "cd1" }))} | portrait basis ${fmt(evalCodec(b, corpus, { mode: "cd1" }))}`);
}
void landTrainSubset;
