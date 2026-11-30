// (a) wire cost of the two carriers on the same words; (b) pcm against the DCT ladder at equal dE.
//   bun bench/lab/verify/tchigh-report/rungs.mjs      (needs bench/lab/tchigh/frontier.json)
import { readFileSync } from "node:fs";
import { loadMethod, marginal } from "../../critic/wire.mjs";
const F = JSON.parse(readFileSync(new URL("../../tchigh/frontier.json", import.meta.url), "utf8"));
// ---- (a) -----------------------------------------------------------------------------------------
for (const id of ["lab-tchigh-s96-n8x6", "lab-tchigh-s149-n12x8"]) for (const corpus of ["corpus", "holdout"]) {
	const m = loadMethod(id, corpus);
	const asFn = m.items.map((it) => ({ ...it, attrs: it.attrs.replace(/l="([^"]*)"/, 'l="--q($1)"') }));
	const a = marginal(m.items, "img"), b = marginal(asFn, "img");
	console.log(`${id} ${corpus}: sorted list raw ${a.raw.toFixed(1)} br11 ${a.br11.toFixed(2)} br5 ${a.br5.toFixed(2)} gz9 ${a.gz9.toFixed(2)} | same words as --q(…) raw ${b.raw.toFixed(1)} br11 ${b.br11.toFixed(2)} br5 ${b.br5.toFixed(2)} gz9 ${b.gz9.toFixed(2)}`);
}
// ---- (b) -----------------------------------------------------------------------------------------
const LADDER = ["lab-tchigh-s96-n8x6", "lab-tchigh-s103-n10x7", "lab-tchigh-s129-n12x8", "lab-tchigh-s149-n12x8", "lab-tchigh-f199-n12x8", "lab-tchigh-f265-n12x8", "lab-tchigh-f318-n12x8"];
for (const corpus of ["corpus", "holdout"]) for (const cost of ["br11", "br5", "gz9"]) {
	const rows = F.corpora[corpus].rows;
	const lad = LADDER.map((id) => rows.find((r) => r.id === id));
	for (const id of ["lab-tchigh-pcm126-n8x6-q4", "lab-tchigh-pcm170-n10x7-q4", "lab-tchigh-pcm211-n10x7-q6", "lab-tchigh-pcm222-n12x8-q4"]) {
		const p = rows.find((r) => r.id === id);
		let i = lad.findIndex((r) => r.dE <= p.dE);
		if (i <= 0) { console.log(`${corpus} ${cost} ${id}: dE ${p.dE.toFixed(2)} outside the DCT ladder`); continue; }
		const a = lad[i - 1], b = lad[i];
		const t = (a.dE - p.dE) / (a.dE - b.dE);
		const bytes = a[cost] + t * (b[cost] - a[cost]);
		const css = a.cssBrotli + t * (b.cssBrotli - a.cssBrotli);
		const be = (css - p.cssBrotli) / (p[cost] - bytes);
		console.log(`${corpus} ${cost.padEnd(4)} ${id.replace("lab-tchigh-", "").padEnd(18)} dE ${p.dE.toFixed(2)} at ${p[cost].toFixed(1)} B, css ${p.cssBrotli} | DCT ladder reaches that dE at ${bytes.toFixed(1)} B (between ${a.id.replace("lab-tchigh-", "")} and ${b.id.replace("lab-tchigh-", "")}), css about ${css.toFixed(0)} | pcm costs +${(p[cost] - bytes).toFixed(1)} B/img (${((p[cost] / bytes - 1) * 100).toFixed(0)}%), page total is smaller with pcm below ${be.toFixed(0)} images`);
	}
}
