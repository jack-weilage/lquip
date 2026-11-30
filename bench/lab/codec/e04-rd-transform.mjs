// E04: quantised rate-distortion of transform codecs (variance-ordered DCT vs PCA) with trained
// Lloyd-Max quantisers and greedy bit allocation; also the value of joint (coordinate-descent) encoding.
import { fmt, loadCorpus } from "./lib.mjs";
import { buildCodec, describe, evalCodec, trainDct } from "./rd.mjs";

const images = await loadCorpus();
const rows = await trainDct();
const budgets = (process.argv[2] ?? "16,20,24,32,40,48,64,80,96,128").split(",").map(Number);
const variants = (process.argv[3] ?? "main").split(",");

for (const B of budgets) {
	for (const kind of ["dct", "pca"]) {
		const codec = buildCodec(kind, rows, B);
		if (variants.includes("main")) {
			console.log(`${kind} ${B}b cd1    | ${fmt(evalCodec(codec, images, { mode: "cd1" }))} | K=${codec.sel.length} ${describe(codec)}`);
		}
		if (variants.includes("modes")) {
			console.log(`${kind} ${B}b round  | ${fmt(evalCodec(codec, images, { mode: "round" }))}`);
			console.log(`${kind} ${B}b cd2    | ${fmt(evalCodec(codec, images, { mode: "cd2" }))}`);
		}
		if (variants.includes("uniform")) {
			for (const range of [1.8, 2.2, 2.6]) {
				const u = buildCodec(kind, rows, B, { quant: "uniform", range });
				console.log(`${kind} ${B}b uniform r=${range} cd1 | ${fmt(evalCodec(u, images, { mode: "cd1" }))} | K=${u.sel.length} ${describe(u)}`);
			}
		}
		if (variants.includes("chroma")) {
			for (const cw of [0.5, 2, 4, 8]) {
				const c = buildCodec(kind, rows, B, { chromaWeight: cw });
				console.log(`${kind} ${B}b chromaW=${cw} cd1 | ${fmt(evalCodec(c, images, { mode: "cd1" }))} | K=${c.sel.length} ${describe(c)}`);
			}
		}
	}
}
