// Model-side sweep: does a larger chroma pool / weight in the multi-number codec (tchigh) restore colour?
//   bun bench/lab/verify/chroma-high/sweep.mjs <config> pool=4x3 weight=6 ...
import { loadCorpus, rgbToLabPlanar } from "../../codec/lib.mjs";
import { configs } from "../../tchigh/configs.mjs";
import { evaluate } from "../../tchigh/eval.mjs";
import { toRgb8 } from "../../tchigh/lib.mjs";

export function colour(img, rgb8) {
	const lab = rgbToLabPlanar(rgb8);
	const P = img.w32 * img.h32;
	let chroma = 0, cs = 0, cr = 0;
	for (let p = 0; p < P; p++) {
		chroma += Math.hypot(lab[P + p] - img.lab32[P + p], lab[2 * P + p] - img.lab32[2 * P + p]);
		cs += Math.hypot(img.lab32[P + p], img.lab32[2 * P + p]);
		cr += Math.hypot(lab[P + p], lab[2 * P + p]);
	}
	return { chroma: (chroma / P) * 100, cs, cr };
}
if (import.meta.main) {
	const images = await loadCorpus();
	const [name, ...variants] = process.argv.slice(2);
	for (const v of variants) {
		const over = {};
		for (const part of v.split(";")) {
			const [k, val] = part.split("=");
			if (k === "pool") over.chromaPool = val.split("x").map(Number);
			else if (k === "weight") over.chromaWeight = Number(val);
			else if (k === "dc") over.chromaDc = [Number(val), Number(val)];
			else over[k] = JSON.parse(val);
		}
		const r = await evaluate({ ...configs[name], ...over }, { images });
		let chroma = 0, cs = 0, cr = 0;
		r.rows.forEach((row, i) => {
			const c = colour(images[i], toRgb8(r.codec.render(row.idx, images[i].w32, images[i].h32)));
			chroma += c.chroma; cs += c.cs; cr += c.cr;
		});
		const nChroma = r.codec.comps.filter((c) => c.ch > 0).length;
		console.log(`${name} ${v.padEnd(22)} dE ${r.dE.toFixed(3)} ssim ${r.ssim.toFixed(3)} chroma ${(chroma / images.length).toFixed(2)} sat ${(cr / cs).toFixed(2)} | ${r.codec.bits.toFixed(0)} bits, ${r.codec.comps.length} comps (${nChroma} chroma) ${r.bytes.toFixed(1)} B`);
	}
}
