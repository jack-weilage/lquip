// Summarises out/bench1-<cfg>.jsonl. Per method: median [min..max] over reps; "over flat" = paired difference
// with the flat-colour run of the same rep, divided by the number of placeholders.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { HERE, METHODS, median } from "./lib.mjs";
const cfg = process.argv[2] ?? "n200";
const useWall = process.argv.includes("--wall");
const rows = readFileSync(join(HERE, "out", `bench1-${cfg}.jsonl`), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const n = rows[0].n;
const VIS = 200; // placeholders inside the 3000x4000 viewport
const t = (o) => (useWall ? o.ms : o.cpuMs);
const metrics = {
	"style µs/el": (r) => (t(r.s.style) * 1000) / n,
	"layout µs/el": (r) => (t(r.s.layout) * 1000) / n,
	"paint µs/el": (r) => ((t(r.s.paint) + t(r.s.prePaint) + t(r.s.layerize)) * 1000) / Math.min(n, VIS * (n > 200 ? 2 : 1)),
	"main ms": (r) => t(r.s.parseHtml) + t(r.s.parseCss) + t(r.s.style) + t(r.s.layout) + t(r.s.prePaint) + t(r.s.paint) + t(r.s.layerize) + t(r.s.commit),
	"rasterCPU ms": (r) => (r.complete === false ? NaN : r.f.rasterVisible?.cpuMs),
	"frame ms": (r) => (r.complete === false ? NaN : r.f.completeMs),
	"gmRecalc µs/el": (r) => (r.gm.recalc * 1000) / n,
};
const by = new Map();
for (const r of rows) { if (!by.has(r.id)) by.set(r.id, []); by.get(r.id).push(r); }
const flat = new Map(by.get("flat").map((r) => [r.rep, r]));
const fmt = (xs, d = 0) => { const s = [...xs].sort((a, b) => a - b); return s.length ? `${median(s).toFixed(d)} [${s[0].toFixed(d)}..${s[s.length - 1].toFixed(d)}]` : "n/a"; };
console.log(`cfg ${cfg}: n=${n}, reps=${by.get("flat").length}, times = ${useWall ? "wall" : "thread CPU"} (frame = wall from navigationStart to DrawFrame of the content frame)`);
const result = {};
const tsv = ["id\tstyle_us_med\tstyle_us_min\tstyle_us_max\tlayout_us\tpaint_us\tmain_ms\tmain_over_flat_us_per_el\traster_cpu_ms\traster_over_flat_ms_per_el\tframe_ms\tframe_over_flat_ms_per_el\tframe_over_min\tframe_over_max"];
for (const id of ["flat", ...METHODS]) {
	const rs = by.get(id);
	if (!rs) continue;
	const line = [id.replace("lab-", "").padEnd(30)];
	result[id] = {};
	for (const [name, fn] of Object.entries(metrics)) {
		const vals = rs.map(fn).filter((v) => Number.isFinite(v));
		const d = name.includes("µs") ? 0 : 0;
		line.push(`${name.split(" ")[0]} ${fmt(vals, d)}`.padEnd(30));
		result[id][name] = { med: median(vals), min: Math.min(...vals), max: Math.max(...vals) };
	}
	// paired deltas over flat
	const dl = (fn, div) => rs.filter((r) => flat.has(r.rep)).map((r) => (fn(r) - fn(flat.get(r.rep))) / div).filter(Number.isFinite);
	const dFrame = dl(metrics["frame ms"], VIS);
	const dRaster = dl(metrics["rasterCPU ms"], VIS);
	const dMain = dl(metrics["main ms"], n);
	result[id].over = { frame: median(dFrame), raster: median(dRaster), main: median(dMain) };
	line.push(`| over flat per el: main ${fmt(dMain.map((x) => x * 1000))} µs  raster ${fmt(dRaster, 2)} ms  frame ${fmt(dFrame, 2)} ms`);
	console.log(line.join(" "));
	const mm = (k) => result[id][k];
	tsv.push([id, mm("style µs/el").med, mm("style µs/el").min, mm("style µs/el").max, mm("layout µs/el").med, mm("paint µs/el").med, mm("main ms").med, median(dMain) * 1000, mm("rasterCPU ms").med, median(dRaster), mm("frame ms").med, median(dFrame), Math.min(...dFrame), Math.max(...dFrame)].map((v) => (typeof v === "number" ? +v.toFixed(2) : v)).join("\t"));
}
const bad = rows.filter((r) => r.complete === false || r.f.sigPaints !== 1 || r.errors);
console.log("runs incomplete / several significant paints / console errors:", bad.length, bad.map((r) => `${r.id}#${r.rep}:${r.complete}:${r.f.sigPaints}:${r.errors}`).join(" "));
console.log("runs where the tree was activated before the visible tiles were rastered:", rows.filter((r) => r.f.rasterBeforeActivation.count < 192).map((r) => `${r.id}#${r.rep}`).join(" ") || "none");
import("node:fs").then((fs) => fs.writeFileSync(join(HERE, "out", `summary-${cfg}${useWall ? "-wall" : ""}.tsv`), tsv.join("\n") + "\n"));
