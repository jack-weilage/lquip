// Style-recalc and paint cost of decoders, on a page with 200 placeholders (240x160 each).
//   bun bench/lab/tclow/perf.mjs baseline lab-tclow-dct-d8 ...
// Payloads come from bench/out/<id>/results.json (run the method in the harness first).
//   recalc:  CDP Performance.getMetrics RecalcStyleDuration delta for inserting the 200 elements (best of 5), µs/element
//   first:   wall time setContent -> two rAFs -> screenshot, minus the same page with flat colours (median of 5), ms/element
//   repaint: wall time for a forced full repaint + screenshot, minus flat (median of 5), ms/element
// Headless software raster on a shared 4-CPU machine: read as relative numbers.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ids = process.argv.slice(2);
const browser = await chromium.launch();
const N = 200;
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const base = "body{margin:0}img.w{display:inline-block;width:240px;height:160px;vertical-align:top}";

async function recalc(css, cells) {
	let best = Infinity;
	for (let rep = 0; rep < 5; rep++) {
		const page = await browser.newPage({ viewport: { width: 2400, height: 3300 } });
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		await page.setContent(`<!doctype html><style>${base}${css}</style><body></body>`);
		const get = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
		const m0 = await get();
		await page.evaluate((html) => { document.body.innerHTML = html; return document.body.offsetHeight; }, cells);
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		const m1 = await get();
		best = Math.min(best, ((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1e6) / N);
		await page.close();
	}
	return best;
}
async function paint(css, cells) {
	const times = [];
	for (let rep = 0; rep < 6; rep++) {
		const page = await browser.newPage({ viewport: { width: 2400, height: 3300 }, deviceScaleFactor: 1 });
		const t0 = performance.now();
		await page.setContent(`<!doctype html><style>${base}${css}</style>${cells}`);
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		await page.screenshot({ type: "jpeg", quality: 30 });
		const t1 = performance.now();
		await page.evaluate(() => { document.body.style.paddingTop = "1px"; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
		await page.screenshot({ type: "jpeg", quality: 30 });
		const t2 = performance.now();
		if (rep) times.push([t1 - t0, t2 - t1]);
		await page.close();
	}
	const med = (k) => times.map((t) => t[k]).sort((a, b) => a - b)[2];
	return [med(0), med(1)];
}
const flatCells = Array.from({ length: N }, () => `<img class=w style="background:#789" src="${GIF}">`).join("");
const flat = await paint("", flatCells);
const flatRecalc = await recalc("", flatCells);
console.log(`flat colour reference: recalc ${flatRecalc.toFixed(1)} µs/el, first frame ${flat[0].toFixed(0)} ms, repaint ${flat[1].toFixed(0)} ms (${N} elements)`);
console.log("method                          recalc µs/el   first-frame ms/el   repaint ms/el   (over flat)");
for (const id of ids) {
	const m = await import(`../../methods/${id}.mjs`);
	const out = JSON.parse(await readFile(new URL(`../../out/${id}/results.json`, import.meta.url), "utf8"));
	const payloads = out.perImage.map((r) => r.payload);
	const cells = Array.from({ length: N }, (_, i) => `<img class=w ${payloads[i % payloads.length]} src="${GIF}">`).join("");
	const r = await recalc(m.css, cells);
	const t = await paint(m.css, cells);
	console.log(`${id.padEnd(30)} ${(r - flatRecalc).toFixed(1).padStart(10)} ${((t[0] - flat[0]) / N).toFixed(3).padStart(16)} ${((t[1] - flat[1]) / N).toFixed(3).padStart(16)}`);
}
await browser.close();
