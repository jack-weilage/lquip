// Parameter sweeps on the model side: bun bench/lab/tchigh/sweep.mjs <config> key=[[v1],[v2]] ... [--norefine]
// Each key takes a JSON array of alternatives (so array-valued options are written as arrays of arrays).
import { loadCorpus } from "../codec/lib.mjs";
import { configs } from "./configs.mjs";
import { evaluate, line } from "./eval.mjs";
const args = process.argv.slice(2);
const [name, ...rest] = args.filter((a) => !a.startsWith("--"));
const axes = rest.map((a) => { const i = a.indexOf("="); return [a.slice(0, i), JSON.parse(a.slice(i + 1))]; });
const images = await loadCorpus();
const combos = axes.reduce((acc, [k, vs]) => acc.flatMap((c) => vs.map((v) => ({ ...c, [k]: v }))), [{}]);
for (const over of combos) {
	try {
		const r = await evaluate({ ...configs[name], ...over }, { images, refine: args.includes("--norefine") ? false : undefined });
		console.log(line(JSON.stringify(over), r));
	} catch (e) { console.log(JSON.stringify(over), "ERR", e.message); }
}
