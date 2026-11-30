// Markdown tables for bench/lab/tchigh/README.md from bench/out results, frontier.json and the perf outputs.
import { existsSync, readFileSync } from "node:fs";
const R = new URL("../../../", import.meta.url).pathname;
const F = JSON.parse(readFileSync(`${R}lab/tchigh/frontier.json`, "utf8"));
const perf = (file) => Object.fromEntries(readFileSync(file, "utf8").split("\n").filter((l) => /^(lab-|baseline)/.test(l)).map((l) => { const p = l.trim().split(/\s+/); return [p[0], p.slice(1).map(Number)]; }));
const mine = perf(`${R}lab/verify/tchigh-report/perf-a.out`);
const rec = { ...perf(`${R}lab/tchigh/perf-1.out`), ...perf(`${R}lab/tchigh/perf-2.out`), ...perf(`${R}lab/tchigh/perf-3.out`) };
const order = ["s96-n8x6", "s103-n8x6", "s103-n10x7", "s129-n9x6", "s129-n10x7", "s129-n12x8", "s149-n10x7", "s149-n12x8", "f199-n10x7", "f199-n12x8", "f265-n10x7", "f265-n12x8", "f318-n12x8", "s103-n8x6-blobs", "s149-n12x8-blobs", "s129-n10x7-cols", "s129-n10x7-poly", "pcm126-n8x6-q4", "pcm170-n10x7-q4", "pcm211-n10x7-q6", "pcm222-n12x8-q4"];
const agg = (id, c) => { const f = `${R}out/${id}/${c === "corpus" ? "results.json" : "results.holdout.json"}`; return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; };
const q = (a) => (a ? `${a.dE.toFixed(2)} / ${a.ssim.toFixed(3)} / ${a.psnr.toFixed(2)} / ${a.dEBlur.toFixed(2)}` : "not run");
console.log("| method | bits | raw B | wire B br11 / br5 / gz9 | corpus dE / ssim / psnr / dEBlur | holdout dE / ssim / psnr / dEBlur | css raw / brotli | recalc µs (mine; recorded) |\n|---|---|---|---|---|---|---|---|");
const row = (id) => {
	const c = agg(id, "corpus"), h = agg(id, "holdout");
	const w = F.corpora.corpus.rows.find((r) => r.id === id);
	const p = `${mine[id] ? mine[id][0].toFixed(0) : "-"}; ${rec[id] ? rec[id][0].toFixed(0) : "-"}`;
	console.log(`| ${id.replace("lab-tchigh-", "").replace("lab-", "")} | ${c.bitsPerImage ?? "-"} | ${c.aggregate.bytesMean.toFixed(1)} | ${w ? `${w.br11.toFixed(1)} / ${w.br5.toFixed(1)} / ${w.gz9.toFixed(1)}` : "-"} | ${q(c.aggregate)} | ${q(h?.aggregate)} | ${c.css.raw} / ${c.css.brotli} | ${p} |`);
};
for (const n of order) row(`lab-tchigh-${n}`);
for (const id of ["lab-tclow-dct-d16", "lab-priorart-lumagrid-6x4-84b", "lab-priorart-lumagrid-8x6-107b", "lab-priorart-lumagrid-8x6-180b", "lab-priorart-lumagrid-12x8-227b", "lab-font2-n14", "lab-font2-n24", "lab-font2-n48", "baseline"]) row(id);
console.log("\nholdout wire bytes (br11 / br5 / gz9):");
for (const n of order) { const w = F.corpora.holdout.rows.find((r) => r.id === `lab-tchigh-${n}`); if (w) console.log(`  ${n}: ${w.br11.toFixed(1)} / ${w.br5.toFixed(1)} / ${w.gz9.toFixed(1)}`); }
