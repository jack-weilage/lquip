// Usage: bun bench/run.mjs <method-id> [--images a,b,c] [--sheet] [--per-image] [--corpus holdout]
// Renders the method in Chromium over the corpus, prints aggregate scores and writes
// bench/out/<id>/results.json plus one render per image.
import { contactSheet, runMethod } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const id = args.find((a) => !a.startsWith("--"));
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
	const index = args.indexOf(`--${name}`);
	return index === -1 ? undefined : args[index + 1];
};
if (!id) {
	console.error("usage: bun bench/run.mjs <method-id> [--images a,b] [--sheet] [--per-image]");
	process.exit(1);
}
const filter = option("images")?.split(",");
const corpus = option("corpus") ?? "corpus";
const result = await runMethod(id, { filter, corpus });
if (flag("per-image")) {
	for (const r of result.perImage) {
		console.log(
			`  ${r.name.padEnd(14)} dE ${r.dE.toFixed(2).padStart(6)}  ssim ${r.ssim.toFixed(3)}  psnr ${r.psnr.toFixed(2)}  ${r.bytes}B  ${r.payload.slice(0, 80)}`,
		);
	}
}
if (flag("sheet")) console.log("sheet:", await contactSheet([id], { filter, corpus }));
