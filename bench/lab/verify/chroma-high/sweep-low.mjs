// Model-side sweep of the one-number codec (tclow) with heavier chroma allocation.
//   bun bench/lab/verify/chroma-high/sweep-low.mjs <config> weight=8,pool=2 ...
import { loadCorpus } from "../../codec/lib.mjs";
import { configs } from "../../tclow/configs.mjs";
import { evaluate } from "../../tclow/eval.mjs";
import { toRgb8 } from "../../tclow/lib.mjs";
import { colour } from "./sweep.mjs";

const images = await loadCorpus();
const [name, ...variants] = process.argv.slice(2);
for (const v of variants) {
	const over = {};
	for (const part of v.split(",")) {
		const [k, val] = part.split("=");
		if (k === "pool") over.chromaPool = Number(val);
		else if (k === "weight") over.chromaWeight = Number(val);
		else if (k === "dc") over.chromaDc = [Number(val), Number(val)];
		else over[k] = JSON.parse(val);
	}
	const r = await evaluate({ ...configs[name], ...over }, { images });
	let chroma = 0, cs = 0, cr = 0;
	r.rows.forEach((row, i) => {
		const c = colour(images[i], toRgb8(r.codec.render(row.payload, images[i].w32, images[i].h32)));
		chroma += c.chroma; cs += c.cs; cr += c.cr;
	});
	console.log(`${name} ${v.padEnd(20)} dE ${r.dE.toFixed(3)} ssim ${r.ssim.toFixed(3)} chroma ${(chroma / images.length).toFixed(2)} sat ${(cr / cs).toFixed(2)} | ${r.codec.layout ?? ""}`);
}
