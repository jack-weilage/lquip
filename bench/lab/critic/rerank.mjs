// Re-ranks the top methods of each family on the independent measures of metrics.mjs, corpus and holdout, and lists
// where a method's rank on a measure differs from its headline-dE rank by 4 places or more.
//   bun bench/lab/critic/rerank.mjs [extra-method-id ...]
import { measureMethod } from "./metrics.mjs";
const FAMILIES = {
	"20-bit shipped format": ["baseline", "lab-enc20-l1"],
	"gradient paste / hex": ["lab-carriers-lin4", "lab-priorart-gaubee-auto", "lab-carriers-blob4x3"],
	"tclow transform (decimal)": ["lab-tclow-sep-d6", "lab-tclow-dct-d8", "lab-tclow-dct-d10", "lab-tclow-dct-d16"],
	"prog (this lab)": ["lab-critic-prog-p16-l40-f19", "lab-critic-prog-p16-l15-f19", "lab-critic-prog-p16-l00"],
	"lumagrid (decimal)": ["lab-priorart-lumagrid-4x3-attr", "lab-priorart-lumagrid-6x4-84b", "lab-priorart-lumagrid-8x6-107b", "lab-priorart-lumagrid-8x6-180b", "lab-priorart-lumagrid-12x8-227b"],
	"font VQ (wrapper)": ["lab-font2-n6", "lab-font2-n12", "lab-font2-n24", "lab-font2-n48", "lab-font2-n96"],
	"data-URI WebP": ["lab-priorart-ref-datauri-webp-8", "lab-priorart-ref-datauri-webp-16"],
};
const extra = process.argv.slice(2);
if (extra.length) FAMILIES.extra = extra;
const cols = [["dE", 1], ["ssim", -1], ["chroma", 1], ["cast", 1], ["msssim", -1], ["gmsd", 1], ["trans", 1], ["spur", 1], ["p90", 1]];
for (const corpus of ["corpus", "holdout"]) {
	const rows = [];
	for (const [fam, ids] of Object.entries(FAMILIES)) for (const id of ids) { const r = await measureMethod(id, corpus); if (r) rows.push({ fam, ...r }); else console.error(`(no ${corpus} result for ${id})`); }
	const rank = {};
	for (const [k, dir] of cols) [...rows].sort((a, b) => dir * (a.agg[k] - b.agg[k])).forEach((r, i) => { (rank[r.id] ??= {})[k] = i + 1; });
	console.log(`\n=== ${corpus} (${rows.length} methods): value and rank; sat = placeholder chroma / source chroma ===`);
	console.log(`${"method".padEnd(34)} ${"B/img".padStart(6)}  ${cols.map(([k]) => k.padStart(10)).join(" ")}   sat`);
	for (const r of rows) console.log(`${r.id.padEnd(34)} ${r.bytes.toFixed(1).padStart(6)}  ${cols.map(([k]) => `${r.agg[k].toFixed(k === "dE" || k === "p90" || k === "chroma" || k === "cast" || k === "trans" || k === "spur" ? 2 : 3)}(${rank[r.id][k]})`.padStart(10)).join(" ")}  ${r.agg.sat.toFixed(2)}`);
	console.log("rank flips against headline dE (|difference| >= 4):");
	for (const r of rows) {
		const flips = cols.slice(1).map(([k]) => [k, rank[r.id][k] - rank[r.id].dE]).filter(([, d]) => Math.abs(d) >= 4);
		if (flips.length) console.log(`  ${r.id.padEnd(34)} dE rank ${String(rank[r.id].dE).padStart(2)}: ${flips.map(([k, d]) => `${k} ${d > 0 ? "+" : ""}${d}`).join(", ")}`);
	}
}
