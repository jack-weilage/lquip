// Labelled contact sheets for the write-up.  bun bench/lab/font3/report-sheets.mjs <outDir>
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { loadCorpus, OUT_DIR } from "../../lib/harness.mjs";
const outDir = process.argv[2];
mkdirSync(outDir, { recursive: true });
const SHEETS = {
	"sheet-equal-bytes": { tile: 168, cols: [["baseline", "shipped", "5 B"], ["lab-enc20-cast", "shipped, new encoder", "5 B"], ["lab-font2-n4", "font, 4 chars", "6 B"], ["lab-font3-s22-n4", "smooth 2×2, 4 chars", "6 B"], ["lab-font2-n6", "font, 6 chars", "7 B"], ["lab-font3-s22-n6", "smooth 2×2, 6 chars", "7 B"], ["lab-font3-s32-n6", "larger blur, 6 chars", "7 B"]] },
	"sheet-24": { tile: 168, cols: [["lab-font2-n24", "font (study)", "24 B"], ["lab-font3-t32-n24", "smooth codebook", "24 B"], ["lab-font3-s32-n24", "+ larger blur", "22 B"], ["lab-font3-s22-n24", "smooth 2×2", "24 B"], ["lab-font3-g11-n24", "filter-free 1×1", "22 B"], ["lab-font3-g21-n24", "filter-free 2×1", "19 B"], ["lab-priorart-ref-datauri-webp-16", "16 px WebP", "79 B"]] },
};
const pick = [["corpus", ["kodim23", "kodim03", "kodim15", "kodim05"]], ["holdout", null]];
for (const [name, { tile, cols }] of Object.entries(SHEETS)) {
	const images = [];
	for (const [corpus, names] of pick) {
		const all = await loadCorpus(null, corpus);
		const want = names ?? all.map((i) => i.name).filter((_, i) => i % 4 === 2).slice(0, 4);
		images.push(...all.filter((i) => want.includes(i.name)));
	}
	const gap = 6, head = 40;
	const width = (cols.length + 1) * (tile + gap) - gap, height = head + images.length * (tile * 0.72 + gap);
	const esc = (s) => s.replace(/&/g, "&amp;");
	const text = [["", "source", ""], ...cols].map(([, a, b], c) => `<text x="${c * (tile + gap) + tile / 2}" y="15" font-family="sans-serif" font-size="12.5" font-weight="600" text-anchor="middle" fill="#111">${esc(a)}</text><text x="${c * (tile + gap) + tile / 2}" y="32" font-family="sans-serif" font-size="11.5" text-anchor="middle" fill="#555">${b}</text>`).join("");
	const composites = [{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${head}">${text}</svg>`), left: 0, top: 0 }];
	let top = head;
	for (const image of images) {
		const k = tile / image.width, w = tile, h = Math.round(image.height * k);
		const hh = Math.min(h, Math.round(tile * 0.72));
		const sources = [image.path, ...cols.map(([id]) => join(OUT_DIR, id, "renders", `${image.name}.png`))];
		for (let c = 0; c < sources.length; c++) composites.push({ input: await sharp(sources[c]).resize({ width: w, height: h, fit: "fill" }).extract({ left: 0, top: Math.floor((h - hh) / 2), width: w, height: hh }).png().toBuffer(), left: c * (tile + gap), top });
		top += hh + gap;
	}
	await sharp({ create: { width, height: Math.round(top), channels: 3, background: "#ffffff" } }).composite(composites).jpeg({ quality: 88 }).toFile(join(outDir, `${name}.jpg`));
	console.log(name, width, Math.round(top));
}
