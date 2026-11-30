// Model-side contact sheet (no browser): one row per image, one column per config variant.
//   bun bench/lab/tclow/show.mjs out.jpg kodim19,kodim23 'dct-d8' 'dct-d8 R=2' 'dct-d8 nodes=[6,4]'
import sharp from "sharp";
import { loadCorpus } from "../codec/lib.mjs";
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";
import { toRgb8 } from "./lib.mjs";
const [out, names, ...variants] = process.argv.slice(2);
const images = await loadCorpus(names.split(","));
const S = 256;
const comps = [];
let x = 0;
for (const variant of variants) {
	const [name, ...over] = variant.split(" ");
	const cfg = { ...configs[name], ...Object.fromEntries(over.map((a) => { const i = a.indexOf("="); return [a.slice(0, i), JSON.parse(a.slice(i + 1))]; })) };
	const codec = await build(cfg);
	let y = 0;
	for (const img of images) {
		const s = S / Math.max(img.width, img.height);
		const w = Math.round(img.width * s), h = Math.round(img.height * s);
		const e = codec.encodeLab(img.lab32, img.w32, img.h32);
		comps.push({ input: await sharp(Buffer.from(toRgb8(codec.render(e.payload, w, h))), { raw: { width: w, height: h, channels: 3 } }).png().toBuffer(), left: x, top: y });
		y += S + 6;
	}
	x += S + 6;
}
await sharp({ create: { width: x, height: images.length * (S + 6), channels: 3, background: "#fff" } }).composite(comps).jpeg({ quality: 90 }).toFile(out);
console.log(out);
