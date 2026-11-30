// Round 2 blind sheets: colour-first variants against round-1 anchors.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadCorpus } from "../../../lib/harness.mjs";
import { sheet } from "./sheets.mjs";

const HERE = import.meta.dirname;
const TIERS = {
	small: ["oracle-grid-4x3", "lab-font2-n14", "lab-tclow-dct-d16", "lab-chroma-d16-cfl-w12", "lab-colour-d16-w24", "lab-font2-n24", "lab-tchigh-s103-n10x7", "lab-chromahi-s103-n10x7-p4x3-w16", "lab-colour-s103-blobs-w16", "lab-newcss-fngrid-4x3", "lab-carriers-blob4x3"],
	large: ["oracle-grid-8x6", "lab-tchigh-s149-n12x8", "lab-chromahi-s149-n12x8-p4x3-w16", "lab-colour-s149-blobs-w16", "lab-colour-s149-blobs-w40", "lab-colour-s149-cells-w40", "lab-font2-n48", "lab-tchigh-f265-n12x8", "lab-chromahi-f265-n12x8-p4x3-w16", "lab-chromahi-f265-n12x8-p5x4-w24", "lab-newcss-fngrid-6x4", "lab-font2-n96", "lab-priorart-ref-datauri-webp-16"],
};
function shuffle(list, seed) {
	const out = [...list];
	let s = seed;
	for (let i = out.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
	return out;
}
const key = {};
const corpusPick = ["kodim03", "kodim05", "kodim08", "kodim13", "kodim15", "kodim19", "kodim21", "kodim23", "p-land-3", "p-land-12", "p-portrait-2", "p-wide-1"];
for (const [tier, list, seed] of [["small", TIERS.small, 23], ["large", TIERS.large, 31]]) {
	const order = shuffle(list, seed);
	const letters = order.map((_, i) => String.fromCharCode(65 + i));
	key[tier] = Object.fromEntries(order.map((id, i) => [letters[i], id]));
	for (const corpus of ["corpus", "holdout"]) {
		const all = (await loadCorpus(null, corpus)).map((i) => i.name);
		// different holdout images from round 1 (offset 3 instead of 1), same corpus picks
		const names = corpus === "corpus" ? corpusPick : all.filter((_, i) => i % 4 === 3).slice(0, 12);
		for (let part = 0; part < 2; part++) {
			await sheet({ ids: order, labels: letters, corpus, names: names.slice(part * 6, part * 6 + 6), output: join(HERE, "blind2", `${tier}-${corpus}-${part + 1}.png`), tile: 150 });
		}
	}
}
await writeFile(join(HERE, "blind2-key.json"), JSON.stringify(key, null, 1));
console.log(key);
