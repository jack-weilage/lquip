// Prints the results table of README.md from bench/out/lab-tclow-*/results{,.holdout}.json.
import { readFileSync } from "node:fs";
import { configs } from "./configs.mjs";
const row = (id) => {
	const read = (f) => { try { return JSON.parse(readFileSync(new URL(`../../out/${id}/${f}`, import.meta.url), "utf8")); } catch { return null; } };
	const c = read("results.json");
	const h = read("results.holdout.json");
	if (!c) return null;
	const a = c.aggregate;
	const f = (r) => (r ? `${r.aggregate.dE.toFixed(2)} / ${r.aggregate.ssim.toFixed(3)} / ${r.aggregate.psnr.toFixed(2)} / ${r.aggregate.dEBlur.toFixed(2)}` : "-");
	return `| ${id.replace("lab-tclow-", "")} | ${c.bitsPerImage ?? "-"} | ${a.bytesMean.toFixed(1)} | ${f(c)} | ${f(h)} | ${c.css.raw} / ${c.css.brotli} |`;
};
console.log("| method | bits | B/img | corpus dE / ssim / psnr / dEBlur | holdout dE / ssim / psnr / dEBlur | css raw / brotli |\n|---|---|---|---|---|---|");
for (const id of ["baseline", "lab-priorart-abs-rada20", "lab-priorart-lumagrid-4x3-attr", ...Object.keys(configs).map((n) => `lab-tclow-${n}`)]) { const r = row(id); if (r) console.log(r); }
