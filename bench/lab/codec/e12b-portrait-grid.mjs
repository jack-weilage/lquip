// E12b: for node grids on portrait images: transposed grid (rows<->cols) vs the landscape grid stretched.
import { evalContinuous, fmt, gridSet, labModel, loadCorpus, loadTrain } from "./lib.mjs";
const corpus = (await loadCorpus()).filter((i) => i.portrait);
const trainp = await loadTrain("trainp", { limit: 96 });
for (const [nx, ny] of [[2, 2], [3, 2], [2, 3], [4, 3], [3, 4], [6, 4], [5, 5], [4, 6], [8, 6]]) for (const transpose of [true, false]) {
	const m = labModel("g", gridSet(nx, ny, "lin", { transpose }), gridSet(1, 1, "lin"));
	console.log(`L ${nx}x${ny} (cols x rows as landscape) ${transpose ? "transposed" : "stretched "} + flat ab | corpus-portraits ${fmt(evalContinuous(m, corpus, { fit: "l1" }))} | picsum-portraits ${fmt(evalContinuous(m, trainp, { fit: "l1" }))}`);
}
