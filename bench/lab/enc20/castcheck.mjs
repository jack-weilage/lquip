// Per-image chroma check from saved harness renders: mean Oklab (a,b) of source vs each method's
// render, flagging images where a method has a larger global colour cast than the baseline.
// Usage: bun bench/lab/enc20/castcheck.mjs id1,id2 [--corpus holdout] [--all]
import { join } from "node:path";
import sharp from "sharp";
import { loadCorpus, OUT_DIR } from "../../lib/harness.mjs";
import { srgbToOklab } from "./model.mjs";
const args = process.argv.slice(2);
const ids = ["baseline", ...args[0].split(",")];
const corpus = args.includes("--corpus") ? args[args.indexOf("--corpus") + 1] : "corpus";
const images = await loadCorpus(undefined, corpus);
async function stats(input, image) {
	const scale = 32 / Math.max(image.width, image.height);
	const w = Math.max(1, Math.round(image.width * scale));
	const h = Math.max(1, Math.round(image.height * scale));
	const d = await sharp(input).removeAlpha().toColourspace("srgb").resize({ width: w, height: h, fit: "fill" }).raw().toBuffer();
	let L = 0, a = 0, b = 0, c = 0;
	for (let i = 0; i < w * h; i++) {
		const q = srgbToOklab(d[i * 3] / 255, d[i * 3 + 1] / 255, d[i * 3 + 2] / 255);
		L += q[0]; a += q[1]; b += q[2]; c += Math.hypot(q[1], q[2]);
	}
	const n = w * h;
	return { L: L / n, a: a / n, b: b / n, c: c / n };
}
const f = (v) => (v * 100).toFixed(1).padStart(5);
const agg = ids.map(() => ({ cast: 0, max: 0, worse: 0, dsat: 0, dLmean: 0 }));
for (const image of images) {
	const src = await stats(image.path, image);
	let line = `${image.name.padEnd(13)} src L${f(src.L)} a${f(src.a)} b${f(src.b)} C${f(src.c)} |`;
	let flag = "";
	let baseCast = 0;
	for (let k = 0; k < ids.length; k++) {
		const r = await stats(join(OUT_DIR, ids[k], "renders", `${image.name}.png`), image);
		const cast = Math.hypot(r.a - src.a, r.b - src.b);
		if (k === 0) baseCast = cast;
		else if (cast > baseCast + 0.01) { flag += ` WORSE:${ids[k].replace("lab-enc20-", "")}`; agg[k].worse++; }
		agg[k].cast += cast; agg[k].max = Math.max(agg[k].max, cast); agg[k].dsat += r.c - src.c; agg[k].dLmean += Math.abs(r.L - src.L);
		line += ` a${f(r.a)} b${f(r.b)} C${f(r.c)} cast${f(cast)} |`;
	}
	if (args.includes("--all") || flag) console.log(line + flag);
}
for (let k = 0; k < ids.length; k++) console.log(`${ids[k].padEnd(26)} mean cast ${f(agg[k].cast / images.length)} max ${f(agg[k].max)}  mean (C render - C source) ${f(agg[k].dsat / images.length)}  mean |L mean error| ${f(agg[k].dLmean / images.length)}  cast worse than baseline by >1: ${agg[k].worse}/${images.length}`);
