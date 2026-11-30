// Style-recalc and paint cost of each decoder on a page with 200 placeholders (150x100 each).
// Reports, per decoder, the best and median of `reps` fresh pages:
//   recalc  - CDP Performance metric RecalcStyleDuration between inserting the elements and the 2nd frame
//   task    - main-thread TaskDuration over the same span (style + layout + paint recording)
//   frame   - wall time from inserting the elements until two animation frames have run
//   paint / raster - sums of Paint and RasterTask trace events (devtools.timeline) for the insertion
// Usage: bun bench/lab/enc20/perf.mjs [reps=7] [name,name]
import { chromium, lcg } from "./chrome.mjs";
import { candidates, shipped } from "./decoders.mjs";

const reps = Number(process.argv[2] ?? 7);
const only = process.argv[3]?.split(",");
const N = 200;
const browser = await chromium.launch();
const rnd = lcg(5);
const values = Array.from({ length: N }, () => Math.floor(rnd() * 2 ** 20) - 2 ** 19);
const carriers = { style: (v) => `style="--lqip:${v}"`, attr: (v) => `l="${v}"` };
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

export async function measure(css, carrier, { trace = false } = {}) {
	const page = await browser.newPage({ viewport: { width: 1600, height: 1300 } });
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Performance.enable");
	const html = values.map((v) => `<img class=b ${carriers[carrier](v)} src="${BLANK}">`).join("");
	await page.setContent(`<style>.b{float:left;width:150px;height:100px}</style><style>${css}</style><body></body>`);
	await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
	const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
	if (trace) await browser.startTracing(page, { categories: ["devtools.timeline", "cc", "disabled-by-default-devtools.timeline"] });
	const m0 = await metrics();
	const frame = await page.evaluate(async (markup) => {
		const t0 = performance.now();
		document.body.innerHTML = markup;
		await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
		return performance.now() - t0;
	}, html);
	const m1 = await metrics();
	let paint = 0;
	let raster = 0;
	if (trace) {
		const events = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
		for (const e of events) {
			if (e.ph !== "X") continue;
			if (e.name === "Paint") paint += e.dur / 1000;
			if (e.name === "RasterTask") raster += e.dur / 1000;
		}
	}
	await page.close();
	return { recalc: (m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000, task: (m1.TaskDuration - m0.TaskDuration) * 1000, frame, paint, raster };
}

if (import.meta.main) {
	const all = { "(no decoder)": { css: "", carrier: "style" }, shipped: { css: shipped, carrier: "style" }, ...candidates };
	const stat = (runs, key) => {
		const v = runs.map((r) => r[key]).sort((a, b) => a - b);
		return `${v[0].toFixed(1).padStart(6)} /${v[v.length >> 1].toFixed(1).padStart(6)}`;
	};
	console.log(`${N} placeholders, best / median of ${reps} pages, ms`);
	console.log(`${"decoder".padEnd(30)} ${"recalc".padStart(14)} ${"µs/el".padStart(6)} ${"task".padStart(14)} ${"frame".padStart(14)} ${"paint".padStart(14)} ${"raster".padStart(14)}`);
	for (const [name, c] of Object.entries(all)) {
		if (only && !only.includes(name)) continue;
		const runs = [];
		for (let i = 0; i < reps; i++) runs.push(await measure(c.css, c.carrier));
		const traced = [];
		for (let i = 0; i < 3; i++) traced.push(await measure(c.css, c.carrier, { trace: true }));
		const best = Math.min(...runs.map((r) => r.recalc));
		console.log(`${name.padEnd(30)} ${stat(runs, "recalc")} ${((best / N) * 1000).toFixed(0).padStart(6)} ${stat(runs, "task")} ${stat(runs, "frame")} ${stat(traced, "paint")} ${stat(traced, "raster")}`);
	}
	await browser.close();
}
