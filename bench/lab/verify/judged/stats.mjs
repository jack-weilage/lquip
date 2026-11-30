// Paired bootstrap of per-image dE differences between methods, per image set.
import { readFileSync } from "node:fs";
const rows = JSON.parse(readFileSync(new URL("./rerun.json", import.meta.url)));
const get = (id, corpus) => rows.find((r) => r.id === id && r.corpus === corpus);
const PAIRS = [
	["lab-enc20-cast", "baseline"],
	["lab-tclow-sep-d6", "baseline"],
	["lab-tclow-dct-d8", "baseline"],
	["lab-tclow-dct-d10", "lab-priorart-lumagrid-4x3-attr"],
	["lab-tclow-dct-d16", "lab-priorart-lumagrid-4x3-attr"],
	["lab-critic-prog-p16-l15-f19", "lab-tclow-dct-d10"],
	["lab-font2-n12", "lab-tclow-dct-d10"],
	["lab-font2-n14", "lab-tclow-dct-d16"],
	["lab-tchigh-s103-n10x7", "lab-priorart-lumagrid-6x4-84b"],
	["lab-font2-n24", "lab-tchigh-s103-n10x7"],
	["lab-font2-n48", "lab-tchigh-s149-n12x8"],
	["lab-tchigh-f265-n12x8", "lab-priorart-lumagrid-12x8-227b"],
	["lab-font2-n96", "lab-tchigh-f265-n12x8"],
	["lab-font2-n96", "lab-priorart-ref-datauri-webp-16"],
];
let seed = 12345;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const out = [];
for (const corpus of ["corpus", "holdout"]) {
	for (const [a, b] of PAIRS) {
		const A = get(a, corpus);
		const B = get(b, corpus);
		if (!A || !B) continue;
		const d = A.perImage.map((p, i) => p.dE - B.perImage[i].dE);
		const mean = d.reduce((x, y) => x + y, 0) / d.length;
		const boots = [];
		for (let k = 0; k < 4000; k++) {
			let s = 0;
			for (let i = 0; i < d.length; i++) s += d[Math.floor(rand() * d.length)];
			boots.push(s / d.length);
		}
		boots.sort((x, y) => x - y);
		const wins = d.filter((x) => x < 0).length;
		out.push({ corpus, a, b, aBytes: A.bytes, bBytes: B.bytes, aDE: A.dE, bDE: B.dE, diff: mean, lo: boots[100], hi: boots[3899], wins, n: d.length });
		console.log(`${corpus.padEnd(8)} ${a.replace("lab-", "").padEnd(28)} ${A.dE.toFixed(2)} @${A.bytes.toFixed(1).padStart(6)}  vs ${b.replace("lab-", "").padEnd(28)} ${B.dE.toFixed(2)} @${B.bytes.toFixed(1).padStart(6)}  diff ${mean.toFixed(2)} [${boots[100].toFixed(2)}, ${boots[3899].toFixed(2)}]  better on ${wins}/${d.length}`);
	}
}
await Bun.write(new URL("./stats.json", import.meta.url), JSON.stringify(out, null, 1));
