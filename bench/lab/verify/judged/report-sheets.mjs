// Labelled (not blind) comparison sheets for the report, as JPEG.
import { join } from "node:path";
import sharp from "sharp";
import { loadCorpus } from "../../../lib/harness.mjs";

const HERE = import.meta.dirname;
const hold = (await loadCorpus(null, "holdout")).map((i) => i.name);
const r1 = hold.filter((_, i) => i % 4 === 1);
const IMAGES = [["corpus", "kodim03"], ["corpus", "kodim23"], ["corpus", "kodim15"], ["corpus", "p-land-12"], ["holdout", r1[4]], ["holdout", r1[2]], ["holdout", r1[3]], ["corpus", "kodim19"]];
async function sheet(file, cols, tile = 168) {
	const gap = 8, head = 44;
	const width = (cols.length + 1) * (tile + gap) - gap;
	let top = head;
	const comps = [];
	const text = [["Source", ""], ...cols.map((c) => [c[1], c[2]])]
		.map(([a, b], c) => `<text x="${c * (tile + gap) + tile / 2}" y="16" font-family="Helvetica, Arial, sans-serif" font-size="13" font-weight="600" text-anchor="middle" fill="#1b1d22">${a}</text><text x="${c * (tile + gap) + tile / 2}" y="34" font-family="Helvetica, Arial, sans-serif" font-size="12" text-anchor="middle" fill="#5b616e">${b}</text>`)
		.join("");
	for (const [corpus, name] of IMAGES) {
		const [image] = (await loadCorpus([name], corpus)).filter((i) => i.name === name);
		const k = tile / image.width;
		const w = tile, h = Math.round(image.height * k);
		const sources = [image.path, ...cols.map((c) => join(HERE, "renders", corpus, c[0], `${name}.png`))];
		for (let c = 0; c < sources.length; c++) comps.push({ input: await sharp(sources[c]).resize({ width: w, height: h, fit: "fill" }).png().toBuffer(), left: c * (tile + gap), top });
		top += h + gap;
	}
	comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${head}">${text}</svg>`), left: 0, top: 0 });
	await sharp({ create: { width, height: top - gap, channels: 3, background: "#ffffff" } }).composite(comps).jpeg({ quality: 86, chromaSubsampling: "4:4:4" }).toFile(join(HERE, "report", file));
	console.log(file, width, top - gap);
}
await sheet("sheet-small.jpg", [
	["baseline", "Shipped", "21 B"],
	["lab-enc20-cast", "New encoder", "21 B, same CSS"],
	["lab-tclow-dct-d8", "One number", "12 B"],
	["lab-tclow-dct-d16", "One number", "20 B"],
	["lab-carriers-blob4x3", "4x3 colour grid", "53 B"],
	["lab-font2-n12", "Font decoder", "14 B, wrapper"],
	["lab-font2-n14", "Font decoder", "19 B, wrapper"],
], 160);
await sheet("sheet-large.jpg", [
	["lab-tchigh-s103-n10x7", "103 bits, luma-led", "36 B"],
	["lab-colour-s96-n6x5-blobs", "96 bits, colour-first", "34 B"],
	["lab-colour-s129-blobs", "129 bits, colour-first", "45 B"],
	["lab-colour-s149-blobs-w16", "149 bits, colour-first", "51 B"],
	["lab-colour-f199-blobs", "199 bits, colour-first", "72 B"],
	["lab-colour-f265-blobs-w24", "265 bits, colour-first", "93 B"],
	["lab-font2-n24", "Font decoder", "28 B, wrapper"],
	["lab-priorart-ref-datauri-webp-16", "16 px WebP data URI", "197 B"],
], 150);
