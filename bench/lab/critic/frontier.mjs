// Pareto frontiers of dE against per-image cost, by raw markup bytes and by wire bytes (from wire.mjs --json output).
//   bun bench/lab/critic/frontier.mjs bench/lab/critic/out/wire-corpus.json
import { readFileSync } from "node:fs";
const rows = JSON.parse(readFileSync(process.argv[2], "utf8")).filter((r) => r.layout !== "addwrap");
for (const key of ["raw", "br11", "br5", "gz9"]) {
	const sorted = [...rows].sort((a, b) => a[key] - b[key]);
	let best = Infinity;
	const front = [];
	for (const r of sorted) if (r.dE < best - 1e-9) { best = r.dE; front.push(r); }
	console.log(`\nfrontier by ${key} bytes/img (each entry beats everything cheaper):`);
	for (const r of front) console.log(`  ${r[key].toFixed(1).padStart(6)} B  dE ${r.dE.toFixed(2)}  ${r.id}${r.element === "div" ? "  [wrapper]" : ""}  (css ${r.css ? r.css.brotli : "-"} B br)`);
	const bare = [];
	best = Infinity;
	for (const r of sorted) if (r.element !== "div" && r.dE < best - 1e-9) { best = r.dE; bare.push(r); }
	console.log(`  bare <img> only: ${bare.map((r) => `${r.id.replace("lab-", "")} ${r.dE.toFixed(2)}@${r[key].toFixed(1)}`).join(" | ")}`);
}
