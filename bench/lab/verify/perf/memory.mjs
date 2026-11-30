// Part 4: renderer memory of a settled page with N placeholders (default 1000, viewport 1500x1200).
// Chrome memory-infra dump (detailed) requested over CDP inside a trace + /proc/<pid>/smaps_rollup of the renderer.
// bun memory.mjs <n> <reps> [ids...]
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, HERE, METHODS, loadMethod, pageHtml, writePage, idle, waitContent } from "./lib.mjs";
const n = +(process.argv[2] ?? 1000);
const reps = +(process.argv[3] ?? 3);
const ids = process.argv.length > 4 ? process.argv.slice(4) : ["flat", ...METHODS];
const out = join(HERE, "out", `memory-n${n}.jsonl`);
const browser = await chromium.launch();
const bcdp = await browser.newBrowserCDPSession();
const smaps = (pid) => {
	try {
		const t = readFileSync(`/proc/${pid}/smaps_rollup`, "utf8");
		const g = (k) => +(t.match(new RegExp(`^${k}:\\s+(\\d+) kB`, "m"))?.[1] ?? NaN);
		return { rssKb: g("Rss"), pssKb: g("Pss"), pssAnonKb: g("Pss_Anon"), pssShmemKb: g("Pss_Shmem"), privateDirtyKb: g("Private_Dirty") };
	} catch (e) { return { error: String(e) }; }
};
for (let rep = 0; rep < reps; rep++) {
	for (const id of [...ids].sort(() => Math.random() - 0.5)) {
		const m = await loadMethod(id);
		const url = writePage(pageHtml(m, n, { cols: 5 }), `mem-${id}`);
		const page = await browser.newPage({ viewport: { width: 1500, height: 1200 }, deviceScaleFactor: 1 });
		await page.goto(url);
		await waitContent(page);
		await idle(page, 1000);
		const pcdp = await page.context().newCDPSession(page);
		await pcdp.send("HeapProfiler.collectGarbage");
		await pcdp.send("HeapProfiler.collectGarbage");
		await idle(page, 300);
		await browser.startTracing(page, { categories: ["disabled-by-default-memory-infra"] });
		const dump = await bcdp.send("Tracing.requestMemoryDump", { levelOfDetail: "detailed" }).catch((e) => ({ error: String(e) }));
		const events = JSON.parse((await browser.stopTracing()).toString("utf8")).traceEvents;
		const procName = new Map();
		for (const e of events) if (e.ph === "M" && e.name === "process_name") procName.set(e.pid, e.args.name);
		const dumps = events.filter((e) => e.ph === "v" || e.ph === "V");
		const row = { id, rep, n, dumpOk: dump.success ?? dump.error, procs: {} };
		// the renderer that hosts our page: the Renderer process with the largest blink_gc
		for (const d of dumps) {
			const pn = procName.get(d.pid) ?? "?";
			const a = d.args?.dumps?.allocators ?? {};
			const tot = d.args?.dumps?.process_totals ?? {};
			const pick = {};
			for (const [k, v] of Object.entries(a)) {
				const size = parseInt(v.attrs?.size?.value ?? "0", 16);
				const top = k.split("/").slice(0, 2).join("/");
				if (/^(cc|blink_gc|malloc|partition_alloc|skia|shared_memory|gpu|v8|font_caches|discardable|viz|web_cache)$/.test(k.split("/")[0]) && k.split("/").length <= 2) pick[top] = Math.max(pick[top] ?? 0, size);
			}
			const key = `${pn}:${d.pid}`;
			row.procs[key] = { ...(row.procs[key] ?? {}), ...pick, totals: Object.keys(tot).length ? tot : row.procs[key]?.totals, smaps: smaps(d.pid) };
		}
		appendFileSync(out, `${JSON.stringify(row)}\n`);
		const rend = Object.entries(row.procs).filter(([k]) => k.startsWith("Renderer")).sort((a, b) => (b[1]["blink_gc"] ?? 0) - (a[1]["blink_gc"] ?? 0))[0];
		console.log(id.padEnd(34), rend?.[0], JSON.stringify(rend?.[1]).slice(0, 600));
		await page.context().close();
	}
}
await browser.close();
