// Renders the JS model of a few tchigh variants for colourful images into one sheet (model-side, no browser).
//   bun bench/lab/verify/chroma-high/look.mjs <config> <out.png> variant...
import sharp from "sharp";
import { prepareImage } from "../../codec/lib.mjs";
import { configs } from "../../tchigh/configs.mjs";
import { build } from "../../tchigh/gen.mjs";
import { toRgb8 } from "../../tchigh/lib.mjs";
import { colour } from "./sweep.mjs";

const IMAGES = ["corpus/kodim03", "corpus/kodim23", "corpus/kodim15", "corpus/kodim05", "corpus/p-land-12", "holdout/coco-021465", "holdout/coco-011149"];
const [name, output, ...variants] = process.argv.slice(2);
const root = new URL("../../../images/", import.meta.url).pathname;
const { readdirSync } = await import("node:fs");
const hold = readdirSync(`${root}holdout`).filter((f) => f.endsWith(".jpg")).map((f) => `holdout/${f.replace(".jpg", "")}`);
const names = [...IMAGES.filter((n) => n.startsWith("corpus")), ...hold.filter((_, i) => [9, 17, 21, 25, 33].includes(i))];
const tile = 160, gap = 6;
const composites = [];
const imgs = [];
for (const n of names) imgs.push({ n, path: `${root}${n}.jpg`, ...(await prepareImage(`${root}${n}.jpg`)) });
for (let r = 0; r < imgs.length; r++) composites.push({ input: await sharp(imgs[r].path).resize({ width: tile, height: tile, fit: "inside" }).png().toBuffer(), left: 0, top: r * (tile + gap) });
for (let c = 0; c < variants.length; c++) {
	const over = {};
	for (const part of variants[c].split(",")) {
		const [k, val] = part.split("=");
		if (k === "pool") over.chromaPool = val.split("x").map(Number);
		else if (k === "weight") over.chromaWeight = Number(val);
		else if (k === "base") continue;
		else over[k] = JSON.parse(val);
	}
	const codec = await build({ ...configs[name], ...over });
	let line = "";
	for (let r = 0; r < imgs.length; r++) {
		const img = imgs[r];
		const e = codec.encodeLab(img.lab32, img.w32, img.h32);
		const col = colour(img, toRgb8(codec.render(e.idx, img.w32, img.h32)));
		line += ` ${col.chroma.toFixed(1)}/${(col.cr / col.cs).toFixed(2)}`;
		const k = tile / Math.max(img.w64, img.h64);
		const w = Math.round(img.w64 * k), h = Math.round(img.h64 * k);
		const rgb = toRgb8(codec.render(e.idx, w, h));
		composites.push({ input: await sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } }).png().toBuffer(), left: (c + 1) * (tile + gap), top: r * (tile + gap) });
	}
	console.log(`${variants[c].padEnd(24)} chroma/sat per image:${line}`);
}
await sharp({ create: { width: (variants.length + 1) * (tile + gap), height: imgs.length * (tile + gap), channels: 3, background: "#fff" } }).composite(composites).png().toFile(output);
