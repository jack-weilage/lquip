// Fast model-side evaluation (no browser): encodes the corpus with a config and scores the JS model's prediction
// with the harness-equivalent metrics of the codec lab.
//   bun bench/lab/tchigh/eval.mjs <config> [key=value ...] [--norefine]
import { brotliCompressSync } from "node:zlib";
import { aggregate, fastScore, loadCorpus } from "../codec/lib.mjs";
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";
import { toRgb8 } from "./lib.mjs";

export function bytesOf(e) { return Object.entries(e.attrs).reduce((a, [k, v]) => a + k.length + 3 + String(v).length, 0); }
export async function evaluate(cfg, { images, refine } = {}) {
	const codec = await build(cfg);
	images ??= await loadCorpus();
	const t0 = performance.now();
	let lin = 0;
	const rows = images.map((img) => {
		const e = codec.encodeLab(img.lab32, img.w32, img.h32, refine === undefined ? {} : { refine });
		lin += e.linearCost;
		return { ...fastScore(img, toRgb8(codec.render(e.idx, img.w32, img.h32)), toRgb8(codec.render(e.idx, img.w64, img.h64))), bytes: bytesOf(codec.wrap(e.idx)), name: img.name, idx: e.idx };
	});
	const ms = (performance.now() - t0) / images.length;
	return { codec, rows, ...aggregate(rows), bytes: rows.reduce((a, r) => a + r.bytes, 0) / rows.length, ms, linearCost: (lin / images.length) * 100 };
}
export const parseOver = (args) => Object.fromEntries(args.filter((a) => /^\w+=/.test(a)).map((a) => { const i = a.indexOf("="); let val; try { val = JSON.parse(a.slice(i + 1)); } catch { val = a.slice(i + 1); } return [a.slice(0, i), val]; }));
export const line = (name, r) => `${name.padEnd(14)} dE ${r.dE.toFixed(3)} ssim ${r.ssim.toFixed(3)} psnr ${r.psnr.toFixed(2)} dEBlur ${r.dEBlur.toFixed(2)} | ${r.codec.bits.toFixed(1)} bits ${r.codec.comps.length} comps ${r.bytes.toFixed(1)} B/img | css ${r.codec.css.length}/${brotliCompressSync(Buffer.from(r.codec.css)).length} | ${r.ms.toFixed(0)} ms/img | lin ${r.linearCost.toFixed(2)}`;
if (import.meta.main) {
	const args = process.argv.slice(2);
	const names = args.filter((a) => !a.includes("=") && !a.startsWith("--"));
	const over = parseOver(args);
	for (const name of names) {
		const r = await evaluate({ ...configs[name], ...over }, { refine: args.includes("--norefine") ? false : undefined });
		console.log(line(name, r));
		if (args.includes("--layout")) console.log(r.codec.layout);
	}
}
