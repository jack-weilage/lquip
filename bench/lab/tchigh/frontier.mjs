// Wire cost and combined frontier for the tchigh methods (written by the tchigh-report audit, not by the lab's author).
//   bun bench/lab/tchigh/frontier.mjs            -> bench/lab/tchigh/frontier.json, wire-corpus.out, wire-holdout.out
// Runs the critic's wire tool (bench/lab/critic/wire.mjs: marginal bytes per image of a realistic 48/50-image gallery
// page, brotli-11 / brotli-5 / gzip-9) for every tchigh method next to the critic's default method list, then computes
// Pareto frontiers of dE (lower is better) and ssim (higher is better) against raw, br11, br5 and gz9 bytes per image,
// over all methods and over bare-<img> methods only.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const WIRE = join(HERE, "..", "critic", "wire.mjs");
const TCHIGH = readdirSync(join(HERE, "..", "..", "methods")).filter((f) => f.startsWith("lab-tchigh-")).map((f) => f.replace(".mjs", ""));
// the critic's DEFAULT_IDS (wire.mjs does not export them) plus two font rungs that have holdout results
const OTHERS = [
	"baseline", "lab-enc20-attr", "lab-tclow-sep-d6", "lab-tclow-dct-d8", "lab-tclow-dct-d10", "lab-tclow-dct-d12", "lab-tclow-dct-d16", "lab-carriers-lindec4",
	"lab-priorart-lumagrid-4x3-attr", "lab-priorart-lumagrid-6x4-84b", "lab-priorart-lumagrid-8x6-107b", "lab-priorart-lumagrid-8x6-180b", "lab-priorart-lumagrid-12x8-227b",
	"lab-carriers-blob4x3", "lab-newcss-fngrid-6x4", "lab-wildcards-hfrac-abs",
	"lab-critic-prog-p16-l40-f19", "lab-critic-prog-p16-l30-f19", "lab-critic-prog-p16-l20-f19", "lab-critic-prog-p16-l15-f19", "lab-critic-prog-p16-l10-f19", "lab-critic-prog-p16-l00",
	"lab-priorart-frzi3", "lab-priorart-gaubee-auto", "lab-carriers-polar6", "lab-carriers-lin3", "lab-carriers-lin4", "lab-carriers-lin6", "lab-carriers-cross33",
	"lab-font2-n4", "lab-font2-n6", "lab-font2-n12", "lab-font2-n14", "lab-font2-n24", "lab-font2-n48", "lab-font2-n96", "lab-font2-n192", "lab-wildcards-fontvq-3x2-n24",
	"lab-priorart-ref-datauri-webp-8", "lab-priorart-ref-datauri-webp-16",
];
const family = (id) => (id.includes("tchigh-pcm") ? "tchigh-pcm" : id.includes("tchigh") ? "tchigh" : id.includes("font") ? "font" : id.includes("lumagrid") ? "lumagrid" : id.includes("tclow") ? "tclow" : id.includes("critic-prog") ? "prog" : id.includes("datauri") ? "reference" : "other");
const COSTS = ["raw", "br11", "br5", "gz9"];
const out = { note: "marginal bytes per image from bench/lab/critic/wire.mjs; wrapper methods are costed with the attribute on a <picture> the page has anyway (layout 'picture'); frontier lists are sorted by cost and each entry beats every cheaper one", corpora: {} };
for (const corpus of ["corpus", "holdout"]) {
	const json = join(HERE, "cache", `wire-${corpus}.json`);
	const text = execFileSync("bun", [WIRE, ...OTHERS, ...TCHIGH, "--corpus", corpus, "--json", json], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
	writeFileSync(join(HERE, `wire-${corpus}.out`), text);
	const rows = JSON.parse(readFileSync(json, "utf8")).filter((r) => r.layout !== "addwrap").map((r) => ({ id: r.id, family: family(r.id), element: r.element, wrapper: r.element === "div", images: r.n, bits: r.bits ?? null, dE: r.dE, ssim: r.ssim, raw: r.raw, br11: r.br11, br5: r.br5, gz9: r.gz9, cssBrotli: r.css?.brotli ?? null, cssRaw: r.css?.raw ?? null }));
	const frontier = (list, cost, metric) => {
		const better = metric === "dE" ? (a, b) => a < b - 1e-9 : (a, b) => a > b + 1e-9;
		let best = metric === "dE" ? Infinity : -Infinity;
		const front = [];
		for (const r of [...list].sort((a, b) => a[cost] - b[cost] || (metric === "dE" ? a.dE - b.dE : b.ssim - a.ssim))) if (better(r[metric], best)) { best = r[metric]; front.push(r.id); }
		return front;
	};
	const fronts = {};
	for (const metric of ["dE", "ssim"]) for (const cost of COSTS) {
		fronts[`${metric}/${cost}`] = { all: frontier(rows, cost, metric), bareImg: frontier(rows.filter((r) => !r.wrapper), cost, metric) };
	}
	for (const r of rows) r.onFrontier = Object.entries(fronts).filter(([, f]) => f.all.includes(r.id)).map(([k]) => k);
	for (const r of rows) r.onBareImgFrontier = r.wrapper ? [] : Object.entries(fronts).filter(([, f]) => f.bareImg.includes(r.id)).map(([k]) => k);
	out.corpora[corpus] = { rows, frontiers: fronts };
}
writeFileSync(join(HERE, "frontier.json"), JSON.stringify(out, null, "\t"));

// ---- report ------------------------------------------------------------------------------------
const f = (v, d = 1) => (v == null ? "-" : v.toFixed(d));
for (const corpus of ["corpus", "holdout"]) {
	const { rows, frontiers } = out.corpora[corpus];
	console.log(`\n### ${corpus}: methods between 9 and 110 wire bytes (brotli-11), sorted by br11; * = on the dE/br11 frontier of all methods, + = of bare-<img> methods only`);
	console.log("| method | el | dE | ssim | raw | br11 | br5 | gz9 | css br |\n|---|---|---|---|---|---|---|---|---|");
	for (const r of [...rows].sort((a, b) => a.br11 - b.br11)) {
		if (r.br11 < 9 || r.br11 > 110) continue;
		const mark = frontiers["dE/br11"].all.includes(r.id) ? " *" : frontiers["dE/br11"].bareImg.includes(r.id) ? " +" : "";
		console.log(`| ${r.id.replace("lab-", "")}${mark} | ${r.wrapper ? "wrap" : "img"} | ${f(r.dE, 2)} | ${f(r.ssim, 3)} | ${f(r.raw)} | ${f(r.br11)} | ${f(r.br5)} | ${f(r.gz9)} | ${r.cssBrotli ?? "-"} |`);
	}
	for (const key of ["dE/br11", "dE/br5", "dE/gz9", "dE/raw", "ssim/br11"]) {
		const [metric, cost] = key.split("/");
		const show = (ids) => ids.map((id) => { const r = rows.find((x) => x.id === id); return `${id.replace("lab-", "")} ${f(r[metric], metric === "dE" ? 2 : 3)}@${f(r[cost])}`; }).join(" | ");
		console.log(`\n${corpus} ${key} frontier, all:      ${show(frontiers[key].all)}`);
		console.log(`${corpus} ${key} frontier, bare img: ${show(frontiers[key].bareImg)}`);
	}
}
