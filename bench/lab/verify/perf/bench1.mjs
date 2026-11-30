// Part 1: page-load cost per placeholder. bun bench1.mjs <cfg> <reps> [ids...]
//   cfg: n200 | n1000 | n200x4 (CPU throttling 4x on the renderer main thread)
// Every rep visits every method once in a fresh shuffled order (flat-colour reference included),
// each in a fresh browser context (fresh renderer process). Appends one JSON line per run to out/bench1-<cfg>.jsonl.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, HERE, METHODS, loadMethod, pageHtml, writePage, traced, summarize, firstFrame, idle, waitContent } from "./lib.mjs";
const cfgName = process.argv[2] ?? "n200";
const reps = +(process.argv[3] ?? 6);
const ids = process.argv.length > 4 ? process.argv.slice(4) : ["flat", ...METHODS];
const CFG = { n200: { n: 200, rate: 1 }, n1000: { n: 1000, rate: 1 }, n200x4: { n: 200, rate: 4 }, n200dup: { n: 200, rate: 1, unique: false } }[cfgName];
const out = join(HERE, "out", `bench1-${cfgName}.jsonl`);
const browser = await chromium.launch();
const methods = new Map();
for (const id of ids) methods.set(id, await loadMethod(id));
const urls = new Map();
for (const id of ids) urls.set(id, writePage(pageHtml(methods.get(id), CFG.n, { unique: CFG.unique ?? true }), `b1-${cfgName}-${id}`));
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const K = 12 * 16; // 3000x4000 viewport = 12 x 16 tiles of 256 px
const extra = new Map(); // per method: extra wait after the sentinel shows, grown until the trace holds all raster work
async function once(id, rep) {
	const page = await browser.newPage({ viewport: { width: 3000, height: 4000 }, deviceScaleFactor: 1 });
	try {
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		if (CFG.rate > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CFG.rate });
		const errors = [];
		page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
		const t0 = performance.now();
		const { events } = await traced(browser, page, async () => {
			await page.goto(urls.get(id));
			await waitContent(page);
			await idle(page, extra.get(id) ?? 250);
		});
		const wall = performance.now() - t0;
		const gm = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
		const s = summarize(events);
		const f = firstFrame(events, K);
		const complete = f.rasterTasks >= K && f.quietMs > 120 && Number.isFinite(f.completeMs);
		return { complete, row: { cfg: cfgName, rep, id, n: CFG.n, wall, s, f, gm: { recalc: gm.RecalcStyleDuration * 1000, layout: gm.LayoutDuration * 1000, recalcCount: gm.RecalcStyleCount, task: gm.TaskDuration * 1000 }, errors: errors.length } };
	} finally {
		await page.context().close();
	}
}
for (let rep = 0; rep < reps; rep++) {
	for (const id of shuffle([...ids])) {
		let r;
		for (let attempt = 0; attempt < 6; attempt++) {
			r = await once(id, rep);
			if (r.complete) break;
			extra.set(id, (extra.get(id) ?? 250) * 2 + 250); // trace ended while tiles were still being rastered: redo with a longer wait
			process.stdout.write(`  (${id}: incomplete raster, ${r.row.f.rasterTasks} tasks, quiet ${Number(r.row.f.quietMs).toFixed(0)} ms -> retry with ${extra.get(id)} ms)\n`);
		}
		const { s, f } = r.row;
		appendFileSync(out, `${JSON.stringify({ ...r.row, complete: r.complete })}\n`);
		process.stdout.write(`${cfgName} rep${rep} ${id.padEnd(34)} style ${s.style.ms.toFixed(1).padStart(7)} (${s.styleElements} el) layout ${s.layout.ms.toFixed(1).padStart(6)} paint ${s.paint.ms.toFixed(1).padStart(6)} rasterVisible ${f.rasterVisible.cpuMs.toFixed(0).padStart(5)} cpu (${f.rasterTasks} tasks) activate ${Number(f.drawMs).toFixed(0).padStart(6)} complete ${Number(f.completeMs).toFixed(0).padStart(6)} ok=${r.complete}\n`);
	}
}
await browser.close();
