// Builds labelled contact sheets from the per-set render copies. With --blind the columns are shuffled and
// lettered, and the key is written to a separate file.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { loadCorpus } from "../../../lib/harness.mjs";
import { HIGH, LOW } from "./rerun.mjs";

const HERE = import.meta.dirname;
const PICK = {
	corpus: ["kodim03", "kodim05", "kodim08", "kodim13", "kodim15", "kodim19", "kodim21", "kodim23", "p-land-3", "p-land-12", "p-portrait-2", "p-wide-1"],
	holdout: null, // every fourth image, 12 in total
};
function shuffle(list, seed) {
	const out = [...list];
	let s = seed;
	for (let i = out.length - 1; i > 0; i--) {
		s = (s * 1103515245 + 12345) % 2147483648;
		const j = s % (i + 1);
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}
export async function sheet({ ids, labels, corpus, names, tile = 144, output, scale = 1 }) {
	const images = (await loadCorpus(names, corpus)).filter((i) => names.includes(i.name));
	const gap = 6;
	const head = 22;
	const columns = ids.length + 1;
	const width = columns * (tile + gap);
	const height = head + images.length * (tile + gap);
	const composites = [];
	const text = ["source", ...labels]
		.map((label, c) => `<text x="${c * (tile + gap) + tile / 2}" y="16" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#111">${label}</text>`)
		.join("");
	composites.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${head}">${text}</svg>`), left: 0, top: 0 });
	for (let r = 0; r < images.length; r++) {
		const image = images[r];
		const k = tile / Math.max(image.width, image.height);
		const w = Math.round(image.width * k);
		const h = Math.round(image.height * k);
		const sources = [image.path, ...ids.map((id) => join(HERE, "renders", corpus, id, `${image.name}.png`))];
		for (let c = 0; c < sources.length; c++) {
			composites.push({
				input: await sharp(sources[c]).resize({ width: w, height: h, fit: "fill" }).png().toBuffer(),
				left: c * (tile + gap) + Math.round((tile - w) / 2),
				top: head + r * (tile + gap) + Math.round((tile - h) / 2),
			});
		}
	}
	let out = sharp({ create: { width, height, channels: 3, background: "#ffffff" } }).composite(composites).png();
	if (scale !== 1) out = sharp(await out.toBuffer()).resize({ width: Math.round(width * scale) }).png();
	await mkdir(join(output, ".."), { recursive: true });
	await out.toFile(output);
	return output;
}
if (import.meta.main) {
	const key = {};
	for (const [tier, list, seed] of [["low", LOW, 7], ["high", HIGH, 11]]) {
		const order = shuffle(list, seed);
		const letters = order.map((_, i) => String.fromCharCode(65 + i));
		key[tier] = Object.fromEntries(order.map((id, i) => [letters[i], id]));
		for (const corpus of ["corpus", "holdout"]) {
			const all = (await loadCorpus(null, corpus)).map((i) => i.name);
			const names = PICK[corpus] ?? all.filter((_, i) => i % 4 === 1).slice(0, 12);
			for (let part = 0; part < 2; part++) {
				const chunk = names.slice(part * 6, part * 6 + 6);
				await sheet({ ids: order, labels: letters, corpus, names: chunk, output: join(HERE, "blind", `${tier}-${corpus}-${part + 1}.png`) });
			}
		}
	}
	await writeFile(join(HERE, "blind-key.json"), JSON.stringify(key, null, 1));
	console.log(key);
}
