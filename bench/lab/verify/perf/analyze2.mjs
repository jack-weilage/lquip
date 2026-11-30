// Summaries for interact / ontop / offscreen / memory jsonl files (medians over reps).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { HERE, METHODS, median } from "./lib.mjs";
const read = (f) => (existsSync(join(HERE, "out", f)) ? readFileSync(join(HERE, "out", f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const order = ["flat", ...METHODS];
const short = (id) => id.replace("lab-", "").replace("priorart-", "");
const which = process.argv[2] ?? "all";
if (which === "all" || which === "interact") {
	const rows = read("interact.jsonl");
	const steps = ["bodyNonInherited", "bodyInheritedColor", "bodyCustomProp", "hoverNoRule", "hoverOutlineRule", "elementClassToggle", "scroll5x1000", "resizeFixed", "resizeFluid"];
	console.log(`\n== interact (200 placeholders, 25 visible; ${Math.max(...rows.map((r) => r.rep)) + 1} reps): style CPU ms (elements restyled) | paint CPU ms | raster CPU ms (tasks)`);
	for (const st of steps) {
		console.log(`-- ${st}`);
		for (const id of order) {
			const rs = rows.filter((r) => r.id === id && r.rec[st]).map((r) => r.rec[st]);
			if (!rs.length) continue;
			const m = (k) => median(rs.map((r) => r[k]));
			console.log(`   ${short(id).padEnd(28)} style ${m("styleCpu").toFixed(2).padStart(8)} ms (${String(m("styleEl")).padStart(4)} el)  layout ${m("layoutCpu").toFixed(2).padStart(6)}  paint ${m("paintCpu").toFixed(2).padStart(6)}  raster ${m("rasterCpu").toFixed(1).padStart(7)} ms (${m("rasterN")} tasks)`);
		}
	}
}
if (which === "all" || which === "ontop") {
	const rows = read("ontop.jsonl");
	console.log(`\n== ontop (100 placeholders, scroll 5 x 1000 px): paint CPU ms | raster CPU ms | removal cost`);
	for (const id of order) {
		for (const v of ["ph", "ph+jpg", "jpg", "ph-rm", "ph+png"]) {
			const rs = rows.filter((r) => r.id === id && r.variant === v);
			if (!rs.length) continue;
			const m = (f) => median(rs.map(f));
			console.log(`   ${short(id).padEnd(26)} ${v.padEnd(7)} scroll: paint ${m((r) => r.scroll.paintCpu).toFixed(1).padStart(6)}  raster ${m((r) => r.scroll.rasterCpu).toFixed(0).padStart(5)} ms (${m((r) => r.scroll.rasterN)} tasks) decode ${m((r) => r.scroll.decodeCpu).toFixed(0)}` + (rs[0].remove ? `   | removing the attribute: style ${m((r) => r.remove.styleCpu).toFixed(2)} ms / ${m((r) => r.remove.styleEl)} el, paint ${m((r) => r.remove.paintCpu).toFixed(1)}, raster ${m((r) => r.remove.rasterCpu).toFixed(0)}` : ""));
		}
	}
}
if (which === "all" || which === "offscreen") {
	const rows = read("offscreen.jsonl");
	console.log(`\n== offscreen (1000 placeholders, 30 visible): LOAD style CPU ms (elements) paint raster | SCROLL 5x1000px style (elements) layout paint raster`);
	for (const id of order) {
		for (const v of ["plain", "cv-group", "cv-self", "lazy"]) {
			const rs = rows.filter((r) => r.id === id && r.variant === v);
			if (!rs.length) continue;
			const m = (f) => median(rs.map(f));
			console.log(`   ${short(id).padEnd(22)} ${v.padEnd(8)} LOAD style ${m((r) => r.load.styleCpu).toFixed(1).padStart(7)} ms (${String(m((r) => r.load.styleEl)).padStart(4)} el) layout ${m((r) => r.load.layoutCpu).toFixed(1).padStart(6)} paint ${m((r) => r.load.paintCpu).toFixed(1).padStart(5)} raster ${m((r) => r.load.rasterCpu).toFixed(0).padStart(5)} frame ${m((r) => r.load.drawMs).toFixed(0).padStart(5)} | SCROLL style ${m((r) => r.scroll.styleCpu).toFixed(1).padStart(6)} ms (${String(m((r) => r.scroll.styleEl)).padStart(4)} el) layout ${m((r) => r.scroll.layoutCpu).toFixed(1).padStart(5)} paint ${m((r) => r.scroll.paintCpu).toFixed(1).padStart(5)} raster ${m((r) => r.scroll.rasterCpu).toFixed(0).padStart(5)}`);
		}
	}
}
if (which === "all" || which === "memory") {
	for (const f of ["memory-n1000.jsonl", "memory-n200.jsonl"]) {
		const rows = read(f);
		if (!rows.length) continue;
		const rend = (r) => Object.entries(r.procs).filter(([k]) => k.startsWith("Renderer")).sort((a, b) => (b[1].blink_gc ?? 0) - (a[1].blink_gc ?? 0))[0]?.[1] ?? {};
		const gpu = (r) => Object.entries(r.procs).filter(([k]) => /GPU/i.test(k))[0]?.[1] ?? {};
		const MB = 1024 * 1024;
		const val = (id, fn) => median(rows.filter((r) => r.id === id).map(fn).filter(Number.isFinite));
		const fl = { pf: val("flat", (r) => parseInt(rend(r).totals?.private_footprint_bytes ?? "0", 16) / MB) };
		console.log(`\n== ${f} (n=${rows[0].n}, viewport 1500x1200, after 2 forced GCs; medians of ${rows.filter((r) => r.id === "flat").length}): renderer private footprint MB (and KB per placeholder over flat) | blink_gc | malloc | partition_alloc | cc tile memory | renderer PSS | GPU process private footprint`);
		for (const id of order) {
			if (!rows.some((r) => r.id === id)) continue;
			const pf = val(id, (r) => parseInt(rend(r).totals?.private_footprint_bytes ?? "0", 16) / MB);
			console.log(`   ${short(id).padEnd(28)} footprint ${pf.toFixed(1).padStart(7)} MB (+${(((pf - fl.pf) * 1024) / rows[0].n).toFixed(1).padStart(6)} KB/el)  blink_gc ${val(id, (r) => (rend(r).blink_gc ?? NaN) / MB).toFixed(1).padStart(6)}  malloc ${val(id, (r) => (rend(r).malloc ?? NaN) / MB).toFixed(1).padStart(6)}  partition_alloc ${val(id, (r) => (rend(r).partition_alloc ?? NaN) / MB).toFixed(1).padStart(6)}  cc/tile ${val(id, (r) => (rend(r)["cc/tile_memory"] ?? NaN) / MB).toFixed(1).padStart(6)}  PSS ${val(id, (r) => (rend(r).smaps?.pssKb ?? NaN) / 1024).toFixed(1).padStart(6)}  gpuProc ${val(id, (r) => parseInt(gpu(r).totals?.private_footprint_bytes ?? "0", 16) / MB).toFixed(1).padStart(6)}`);
		}
	}
}
