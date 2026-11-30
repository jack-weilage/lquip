// Colour metrics from the renders the harness saved (bench/out/<id>/renders), using critic/metrics.mjs measure()
// read-only (no cache is written).   bun colour.mjs [--corpus holdout] id ...
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { measure } from "../../critic/metrics.mjs";
import { BENCH } from "./common.mjs";
import { TOP12 } from "./ev.mjs";
const args = process.argv.slice(2);
const ci = args.indexOf("--corpus");
const corpus = ci >= 0 ? args[ci + 1] : "corpus";
const ids = args.filter((a, i) => !a.startsWith("--") && i !== ci + 1 - (ci < 0 ? 1e9 : 0));
console.log(`${corpus}: harness dE/ssim + colour metrics at 16 px from the saved Chromium renders${corpus === "corpus" ? "; top12 = the 12 most colourful corpus images" : ""}`);
for (const id of ids) {
	const file = join(BENCH, "out", id, corpus === "corpus" ? "results.json" : `results.${corpus}.json`);
	if (!existsSync(file)) { console.log(`${id}: no ${corpus} results`); continue; }
	const res = JSON.parse(readFileSync(file, "utf8"));
	const per = [];
	for (const p of res.perImage) {
		const src = [".jpg", ".png", ".jpeg", ".webp"].map((e) => join(BENCH, "images", corpus, p.name + e)).find(existsSync);
		per.push({ name: p.name, dE: p.dE, ssim: p.ssim, ...(await measure(src, join(BENCH, "out", id, "renders", `${p.name}.png`))) });
	}
	const A = (rows) => { const m = (k) => rows.reduce((a, r) => a + r[k], 0) / rows.length; return { dE: m("dE"), ssim: m("ssim"), chroma: m("chroma"), cast: m("cast"), sat: m("satOut") / m("satSrc") }; };
	const a = A(per);
	let line = `${id.padEnd(26)} ${res.aggregate.bytesMean.toFixed(1).padStart(5)} B  dE ${a.dE.toFixed(2)} ssim ${a.ssim.toFixed(3)} chroma ${a.chroma.toFixed(2)} cast ${a.cast.toFixed(2)} sat ${a.sat.toFixed(2)}`;
	if (corpus === "corpus") { const t = A(per.filter((r) => TOP12.includes(r.name))); line += ` | top12 dE ${t.dE.toFixed(2)} chroma ${t.chroma.toFixed(2)} sat ${t.sat.toFixed(2)}`; }
	console.log(line);
}
