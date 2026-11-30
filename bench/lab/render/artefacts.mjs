// artefacts.mjs: smoothness/artefact statistics of saved renders (bench/out/<id>/renders/*.png) downscaled to 128px on the long side (so +-1 level rounding noise averages out, structure stays).
//   lap99  = 99th percentile of |Laplacian| of luma (5-point, levels)  -> creases / hard edges
//   step99.9 = 99.9th percentile of |forward difference| of luma per px -> hard steps / banding
//   hf     = mean |render - gaussian(render, sigma 4px)| luma           -> overall high-frequency content
// usage: bun artefacts.mjs id1 id2 ... | --re regex
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { OUT_DIR } from "../../lib/harness.mjs";
const args = process.argv.slice(2);
let ids = args.filter((a) => !a.startsWith("--"));
if (args.includes("--re")) { const re = new RegExp(args[args.indexOf("--re") + 1]); ids = (await readdir(OUT_DIR)).filter((d) => re.test(d)); }
const pctl = (arr, p) => { const s = Float64Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
export async function stats(dir) {
	const files = (await readdir(dir)).filter((f) => f.endsWith(".png"));
	let L = 0, S = 0, HF = 0;
	for (const f of files) {
		const meta = await sharp(join(dir, f)).metadata();
		const sc = 128 / Math.max(meta.width, meta.height);
		const small = await sharp(join(dir, f)).removeAlpha().resize({ width: Math.round(meta.width * sc), height: Math.round(meta.height * sc), kernel: "linear", fit: "fill" }).png().toBuffer();
		const { data, info } = await sharp(small).raw().toBuffer({ resolveWithObject: true });
		const { width: w, height: h } = info;
		const lum = new Float64Array(w * h);
		for (let i = 0; i < w * h; i++) lum[i] = 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
		const blur = await sharp(small).blur(2).raw().toBuffer();
		const lap = [], step = [];
		let hf = 0;
		for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
			const i = y * w + x;
			lap.push(Math.abs(4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w]));
			step.push(Math.max(Math.abs(lum[i + 1] - lum[i]), Math.abs(lum[i + w] - lum[i])));
			hf += Math.abs(lum[i] - (0.299 * blur[i * 3] + 0.587 * blur[i * 3 + 1] + 0.114 * blur[i * 3 + 2]));
		}
		L += pctl(lap, 0.99); S += pctl(step, 0.999); HF += hf / lap.length;
	}
	return { lap99: L / files.length, step999: S / files.length, hf: HF / files.length };
}
if (import.meta.main) for (const id of ids) {
	const s = await stats(join(OUT_DIR, id, "renders"));
	console.log(`${id.padEnd(34)} lap99 ${s.lap99.toFixed(2).padStart(6)}  step99.9 ${s.step999.toFixed(2).padStart(6)}  hf ${s.hf.toFixed(3)}`);
}
