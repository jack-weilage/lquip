// Offline bound for per-image rate allocation: uses the per-image dE the harness already measured for the fixed-rate
// tclow methods and picks, per image, the codec minimising dE + lambda*bytes.
//   bun bench/lab/critic/rd-plan.mjs [--corpus holdout]
import { readFileSync } from "node:fs";
const corpus = process.argv.includes("--corpus") ? process.argv[process.argv.indexOf("--corpus") + 1] : "corpus";
const file = corpus === "corpus" ? "results.json" : `results.${corpus}.json`;
const load = (id) => JSON.parse(readFileSync(new URL(`../../out/lab-tclow-${id}/${file}`, import.meta.url), "utf8"));
const all = ["sep-d6", "sep-d7", "dct-d7", "dct-d8", "dct-d10", "dct-d12", "dct-d15", "dct-d16", "dct-d15-n6x5"];
const R = Object.fromEntries(all.map((id) => [id, load(id)]));
const n = R["dct-d8"].perImage.length;
const fixed = ["dct-d7", "dct-d8", "dct-d10", "dct-d12", "dct-d15", "dct-d16"].map((id) => [R[id].aggregate.bytesMean, R[id].aggregate.dE]);
const interp = (B) => { for (let i = 0; i + 1 < fixed.length; i++) if (B >= fixed[i][0] && B <= fixed[i + 1][0]) return fixed[i][1] + ((B - fixed[i][0]) / (fixed[i + 1][0] - fixed[i][0])) * (fixed[i + 1][1] - fixed[i][1]); return NaN; };
console.log(corpus, "fixed:", fixed.map(([b, d]) => `${d.toFixed(2)}@${b.toFixed(1)}`).join(" "));
const sets = { all7: ["sep-d6", "dct-d7", "dct-d8", "dct-d10", "dct-d12", "dct-d15", "dct-d16"], "s6+8+10+12+16": ["sep-d6", "dct-d8", "dct-d10", "dct-d12", "dct-d16"], "8+12+16": ["dct-d8", "dct-d12", "dct-d16"], "s6+10+16": ["sep-d6", "dct-d10", "dct-d16"], "s6+8+12+16": ["sep-d6", "dct-d8", "dct-d12", "dct-d16"], "7+10+12+16": ["dct-d7", "dct-d10", "dct-d12", "dct-d16"], "8+16": ["dct-d8", "dct-d16"], "s6+16": ["sep-d6", "dct-d16"], "s6+12": ["sep-d6", "dct-d12"], "s7+15n6x5": ["sep-d7", "dct-d15-n6x5"] };
for (const [name, ids] of Object.entries(sets)) {
	const line = [];
	for (const lam of [0.05, 0.08, 0.1, 0.12, 0.15, 0.2, 0.3]) {
		let dE = 0, B = 0;
		for (let i = 0; i < n; i++) { let best = Infinity, bk = null; for (const id of ids) { const p = R[id].perImage[i]; const c = p.dE + lam * p.bytes; if (c < best) { best = c; bk = p; } } dE += bk.dE; B += bk.bytes; }
		dE /= n; B /= n;
		line.push(`${dE.toFixed(2)}@${B.toFixed(1)}(${(interp(B) - dE >= 0 ? "-" : "+")}${Math.abs(interp(B) - dE).toFixed(2)})`);
	}
	console.log(name.padEnd(15), line.join("  "));
}
