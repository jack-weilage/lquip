// Round 3 blind sheets: gradient-only colour-first ladder against anchors.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadCorpus } from "../../../lib/harness.mjs";
import { sheet } from "./sheets.mjs";
const HERE = import.meta.dirname;
const list = ["oracle-grid-4x3", "lab-carriers-blob4x3", "lab-font2-n24", "lab-chromahi-f265-n12x8-p5x4-w24", "lab-colour-s103-blobs-w16", "lab-tchigh-s103-n10x7", "lab-colour-s96-n6x5-blobs", "lab-colour-s129-blobs", "lab-colour-s149-blobs-w16", "lab-colour-f199-blobs", "lab-colour-f265-blobs-w24", "lab-tclow-dct-d16"];
let s = 47;
const order = [...list];
for (let i = order.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
const letters = order.map((_, i) => String.fromCharCode(65 + i));
const corpusPick = ["kodim03", "kodim23", "kodim15", "kodim05", "p-land-12", "kodim19", "kodim07", "kodim14", "p-land-5", "p-square-2", "p-portrait-1", "p-wide-2"];
for (const corpus of ["corpus", "holdout"]) {
	const all = (await loadCorpus(null, corpus)).map((i) => i.name);
	const names = corpus === "corpus" ? corpusPick : all.filter((_, i) => i % 4 === 2).slice(0, 12);
	for (let part = 0; part < 2; part++) await sheet({ ids: order, labels: letters, corpus, names: names.slice(part * 6, part * 6 + 6), output: join(HERE, "blind3", `all-${corpus}-${part + 1}.png`), tile: 150 });
}
await writeFile(join(HERE, "blind3-key.json"), JSON.stringify({ all: Object.fromEntries(order.map((id, i) => [letters[i], id])) }, null, 1));
console.log(Object.fromEntries(order.map((id, i) => [letters[i], id])));
