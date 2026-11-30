// Blind contact sheets for the font3 judging round: line-ups of 8 to 12 methods, columns shuffled and lettered,
// 24 photos each (the photo picks of the study's third round). Sheets go to <outDir>, the key stays in this folder.
//   bun bench/lab/font3/blind.mjs <outDir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { loadCorpus, OUT_DIR } from "../../lib/harness.mjs";
const outDir = process.argv[2];
const LINEUPS = {
	small: ["baseline", "lab-enc20-cast", "lab-tclow-dct-d16", "lab-font2-n6", "lab-font2-n12", "lab-font3-s32-n6", "lab-font3-s22-n6", "lab-font3-g11-n6", "lab-font3-s32-n12", "lab-font3-s22-n12", "lab-font3-g11-n12", "lab-colour-s96-n6x5-blobs"],
	medium: ["lab-font2-n12", "lab-font2-n24", "lab-font3-t32-n24", "lab-font3-s32-n24", "lab-font3-s22-n24", "lab-font3-g11-n24", "lab-font3-g21-n24", "lab-colour-s96-n6x5-blobs", "lab-colour-s149-blobs-w16", "lab-carriers-blob4x3", "lab-priorart-ref-datauri-webp-16", "lab-tclow-dct-d16"],
	// equal-bytes round: four characters cost about what the shipped format does on the wire
	tiny: ["baseline", "lab-enc20-cast", "lab-font2-n4", "lab-font3-s22-n4", "lab-font3-s32-n4", "lab-font2-n6", "lab-font3-s22-n6", "lab-tclow-dct-d16"],
};
const corpusPick = ["kodim03", "kodim23", "kodim15", "kodim05", "p-land-12", "kodim19", "kodim07", "kodim14", "p-land-5", "p-square-2", "p-portrait-1", "p-wide-2"];
async function sheet({ ids, labels, corpus, names, tile = 150, output }) {
	const images = (await loadCorpus(names, corpus)).filter((i) => names.includes(i.name));
	const gap = 6, head = 22;
	const width = (ids.length + 1) * (tile + gap), height = head + images.length * (tile + gap);
	const text = ["source", ...labels].map((label, c) => `<text x="${c * (tile + gap) + tile / 2}" y="16" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#111">${label}</text>`).join("");
	const composites = [{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${head}">${text}</svg>`), left: 0, top: 0 }];
	for (let r = 0; r < images.length; r++) {
		const image = images[r];
		const k = tile / Math.max(image.width, image.height);
		const w = Math.round(image.width * k), h = Math.round(image.height * k);
		const sources = [image.path, ...ids.map((id) => join(OUT_DIR, id, "renders", `${image.name}.png`))];
		for (let c = 0; c < sources.length; c++) composites.push({ input: await sharp(sources[c]).resize({ width: w, height: h, fit: "fill" }).png().toBuffer(), left: c * (tile + gap) + Math.round((tile - w) / 2), top: head + r * (tile + gap) + Math.round((tile - h) / 2) });
	}
	await sharp({ create: { width, height, channels: 3, background: "#ffffff" } }).composite(composites).png().toFile(output);
}
const key = {};
let seed = 91;
for (const [tier, list] of Object.entries(LINEUPS)) {
	const order = [...list];
	for (let i = order.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) % 2147483648; const j = seed % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
	const letters = order.map((_, i) => String.fromCharCode(65 + i));
	key[tier] = Object.fromEntries(order.map((id, i) => [letters[i], id]));
	mkdirSync(join(outDir, tier), { recursive: true });
	for (const corpus of ["corpus", "holdout"]) {
		const all = (await loadCorpus(null, corpus)).map((i) => i.name);
		const names = corpus === "corpus" ? corpusPick : all.filter((_, i) => i % 4 === 2).slice(0, 12);
		for (let part = 0; part < 2; part++) await sheet({ ids: order, labels: letters, corpus, names: names.slice(part * 6, part * 6 + 6), output: join(outDir, tier, `${corpus}-${part + 1}.png`) });
	}
}
mkdirSync(join(import.meta.dirname, "judged"), { recursive: true });
writeFileSync(join(import.meta.dirname, "judged", "key.json"), JSON.stringify(key, null, 1));
console.log(key);
