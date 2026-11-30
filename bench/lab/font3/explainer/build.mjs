// Builds the interactive explainer page: injects the study font's palette, codebook and real payloads into
// template.html and writes index.html plus photo thumbnails.   bun bench/lab/font3/explainer/build.mjs <outDir>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { decoderCss, KEY } from "../../font2/fontvq2.mjs";
import { ALPHABET } from "../../font2/lib.mjs";
import { lowresCss } from "../lowres.mjs";
const HERE = import.meta.dirname, BENCH = join(HERE, "..", "..", "..");
const outDir = process.argv[2];
mkdirSync(outDir, { recursive: true });
const book = JSON.parse(readFileSync(join(BENCH, "lab", "font2", "books", "3x2-s0.85-mix0.02-K90-P64-cw3.json"), "utf8"));
const css = (await import("../../../methods/lab-font2-n24.mjs")).css;
const font = css.match(/@font-face\{[^}]*src:url\(([^)]*)\)/)[1];
const photos = [["kodim23", "Parrots"], ["kodim03", "Hats"], ["kodim15", "Painted face"], ["kodim21", "Lighthouse"], ["kodim05", "Motocross"], ["kodim19", "Fence (portrait)"]];
const tiers = [["lab-font2-n4", 4], ["lab-font2-n12", 12], ["lab-font2-n24", 24]];
const results = Object.fromEntries(tiers.map(([id]) => [id, JSON.parse(readFileSync(join(BENCH, "out", id, "results.json"), "utf8")).perImage]));
const samples = [];
for (const [name, label] of photos) {
	const path = join(BENCH, "images", "corpus", `${name}.jpg`);
	const meta = await sharp(path).metadata();
	const w = meta.width >= meta.height ? 360 : 240;
	await sharp(path).resize({ width: w }).jpeg({ quality: 78 }).toFile(join(outDir, `${name}.jpg`));
	const payloads = {};
	for (const [id, n] of tiers) {
		const m = results[id].find((r) => r.name === name).payload.match(/^([a-z])="(.*)"$/);
		payloads[n] = [m[1].charCodeAt(0) - 96, m[2].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")];
	}
	samples.push({ name, label, aspect: meta.width / meta.height, payloads });
}
// The two real stylesheets for the live boxes. The alpha-key filter is referenced in-document (#lqk) instead of
// through its data: URL, which a sandboxed page may refuse to load.
const inDoc = (c) => c.replaceAll(KEY, "url(#lqk)");
const data = { alphabet: ALPHABET.join(""), palette: book.palette, book: book.book, bw: 3, bh: 2, sigma: 0.85, samples,
	cssStudy: inDoc(decoderCss({ url: font, bw: 3, bh: 2, sigma: 0.85 })), cssLow: inDoc(lowresCss({ url: font, bw: 3, bh: 2, sigma: 0.85 })) };
writeFileSync(join(outDir, "index.html"), readFileSync(join(HERE, "template.html"), "utf8").replace("/*DATA*/null", JSON.stringify(data)));
console.log("wrote", outDir, `${JSON.stringify(data).length} B of data`, samples.map((s) => `${s.name} ${JSON.stringify(s.payloads[4])}`).join(" "));
