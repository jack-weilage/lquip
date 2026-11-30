// Probe 05: style-recalc / layout / paint / raster cost of the decoder. 200 placeholders (240x160) on one page.
// Per variant: CDP Performance metrics (RecalcStyleDuration, LayoutDuration) for the first frame, trace-event sums
// (Paint, PrePaint, Layerize, RasterTask + ImageDecode on any thread), and wall time setContent -> 2 rAF ->
// screenshot. Everything is reported as the median of 5 runs, minus nothing (the flat-colour page is listed too).
import { readFileSync } from "node:fs";
import { chromium } from "./lib.mjs";
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const COUNT = 200;
const ids = process.argv.slice(2);
const browser = await chromium.launch();
async function run(css, cells) {
	const rows = [];
	for (let rep = 0; rep < 6; rep++) {
		const page = await browser.newPage({ viewport: { width: 2400, height: 2200 }, deviceScaleFactor: 1 });
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		await page.setContent("<!doctype html><body></body>");
		const events = [];
		cdp.on("Tracing.dataCollected", (e) => events.push(...e.value));
		await cdp.send("Tracing.start", { traceConfig: { includedCategories: ["devtools.timeline", "cc", "disabled-by-default-devtools.timeline"] }, transferMode: "ReportEvents" });
		const m0 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
		const t0 = performance.now();
		await page.setContent(`<!doctype html><style>body{margin:0}.w,img.w{position:relative;display:inline-block!important;width:240px;height:160px;vertical-align:top}${css}</style>${cells}`);
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		await page.screenshot({ type: "jpeg", quality: 30 });
		const wall = performance.now() - t0;
		const m1 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
		const done = new Promise((r) => cdp.once("Tracing.tracingComplete", r));
		await cdp.send("Tracing.end");
		await done;
		const sum = (names) => events.filter((e) => e.ph === "X" && names.includes(e.name)).reduce((s, e) => s + e.dur / 1000, 0);
		rows.push({ wall, recalc: (m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000, layout: (m1.LayoutDuration - m0.LayoutDuration) * 1000, paint: sum(["Paint", "PrePaint", "Layerize"]), raster: sum(["RasterTask", "ImageDecodeTask", "GPUTask"]) });
		await page.close();
	}
	rows.shift();
	const med = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(rows.length / 2)];
	return { wall: med("wall"), recalc: med("recalc"), layout: med("layout"), paint: med("paint"), raster: med("raster") };
}
const fmt = (label, r, flat) => `${label.padEnd(44)} recalc ${r.recalc.toFixed(1).padStart(6)}  layout ${r.layout.toFixed(1).padStart(6)}  paint ${r.paint.toFixed(1).padStart(6)}  raster ${r.raster.toFixed(0).padStart(5)}  wall ${r.wall.toFixed(0).padStart(5)} ms${flat ? `  | over flat: ${(r.wall - flat.wall).toFixed(0)} ms = ${((r.wall - flat.wall) / COUNT).toFixed(2)} ms/placeholder` : ""}`;
const flat = await run("", Array.from({ length: COUNT }, () => `<img class=w style="background:#789" src="${GIF}">`).join(""));
console.log(fmt("flat colour reference", flat));
for (const spec of ids) {
	const [id, ...mods] = spec.split("+");
	const m = await import(`../../methods/${id}.mjs`);
	const out = JSON.parse(readFileSync(new URL(`../../out/${id}/results.json`, import.meta.url), "utf8"));
	const payloads = out.perImage.filter((r) => /kodim(0[1235678]|1[1-6]|2\d)|p-land/.test(r.name)).map((r) => r.payload);
	let css = m.css;
	for (const mod of mods) {
		if (mod === "nofilter") css = css.replace(/;filter:[^}]*\}/, "}");
		if (mod === "blurOnly") css = css.replace(/(filter:blur\([^)]*\)) url\([^}]*\}/, "$1}");
	}
	const cells = Array.from({ length: COUNT }, (_, i) => { const p = payloads[i % payloads.length]; return m.element === "div" ? `<div class=w ${p}></div>` : `<img class=w ${p} src="${GIF}">`; }).join("");
	console.log(fmt(spec, await run(css, cells), flat));
}
await browser.close();
