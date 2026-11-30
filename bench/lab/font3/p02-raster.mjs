// Raster cost of the nodes font by glyph construction: 100 placeholders of 24 characters (6x4 nodes) at 300x200.
//   bun bench/lab/font3/p02-raster.mjs <dir with probe-*.ttf>
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "../font2/lib.mjs";
import { nodesCss } from "./nodescss.mjs";
const dir = process.argv[2], COUNT = 100;
const m = JSON.parse(readFileSync(join(import.meta.dirname, "methods", "g11-n24.json"), "utf8"));
const payloads = Object.values(m.payloads).filter((p) => p[0] === "f");
const cells = Array.from({ length: COUNT }, (_, i) => { const p = payloads[i % payloads.length]; const r = i % p[1].length; return `<div class=w ${p[0]}="${(p[1].slice(r) + p[1].slice(0, r)).replace(/"/g, "")}"></div>`; }).join("");
const font2 = (await import("../../methods/lab-font2-n24.mjs")).css;
const f2pay = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "out", "lab-font2-n24", "results.json"), "utf8")).perImage.map((r) => r.payload);
const variants = [["flat colour", "", Array.from({ length: COUNT }, () => `<div class=w style="background:#789"></div>`).join("")],
	["font2 (COLRv0 + blur filter)", font2, Array.from({ length: COUNT }, (_, i) => `<div class=w ${f2pay[i % f2pay.length]}></div>`).join("")],
	...["solid", "gradient", "terms1", "terms4"].map((v) => [`nodes font: ${v}`, nodesCss({ url: `data:font/ttf;base64,${readFileSync(join(dir, `probe-${v}.ttf`)).toString("base64")}`, bw: 1, bh: 1 }), cells])];
const browser = await chromium.launch();
for (const [label, css, body] of variants) {
	const rows = [];
	for (let rep = 0; rep < 3; rep++) {
		const page = await browser.newPage({ viewport: { width: 3100, height: 2100 }, deviceScaleFactor: 1 });
		const cdp = await page.context().newCDPSession(page);
		await page.setContent("<!doctype html><body></body>");
		const events = [];
		cdp.on("Tracing.dataCollected", (e) => events.push(...e.value));
		await cdp.send("Tracing.start", { traceConfig: { includedCategories: ["devtools.timeline", "cc", "disabled-by-default-devtools.timeline"] }, transferMode: "ReportEvents" });
		const t0 = performance.now();
		await page.setContent(`<!doctype html><style>body{margin:0}.w{display:inline-block!important;width:300px;height:200px;vertical-align:top}${css}</style>${body}`);
		await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
		await page.screenshot({ type: "jpeg", quality: 30 });
		const wall = performance.now() - t0;
		const done = new Promise((r) => cdp.once("Tracing.tracingComplete", r));
		await cdp.send("Tracing.end");
		await done;
		rows.push({ wall, raster: events.filter((e) => e.ph === "X" && e.name === "RasterTask").reduce((s, e) => s + (e.tdur ?? e.dur) / 1000, 0) });
		await page.close();
	}
	const med = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[1];
	console.log(`${label.padEnd(32)} raster CPU ${(med("raster") / COUNT).toFixed(2).padStart(7)} ms/placeholder   wall ${med("wall").toFixed(0).padStart(6)} ms`);
}
await browser.close();
