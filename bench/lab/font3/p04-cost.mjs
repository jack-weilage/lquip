// Whole-browser cost of a placeholder: thread CPU summed over every process and thread (renderer main thread,
// raster workers, compositor, viz), minus a flat-colour page, per placeholder. 100 placeholders at 300x200, a
// different payload each. "edge" is the largest one-pixel step with the blur switched off: about 55 for cells
// rastered at screen size, 10 to 20 when a small raster was stretched.
//   bun bench/lab/font3/p04-cost.mjs [--rate 4] <method-id> ...
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, sharp } from "../font2/lib.mjs";
const args = process.argv.slice(2);
const rate = args[0] === "--rate" ? +args.splice(0, 2)[1] : 1;
// --scroll: 400 placeholders, 50 in view; the trace covers a wheel scroll over the other 350 (100 px every 30 ms)
const scroll = args[0] === "--scroll" ? !!args.shift() : false;
const COUNT = scroll ? 400 : 100, GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const browser = await chromium.launch();
const html = (css, body) => `<!doctype html><style>body{margin:0}.w{display:inline-block!important;width:300px;height:200px;vertical-align:top}${css}</style>${body}`;
const settle = () => document.fonts.ready.then(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 400)));
async function load(id) {
	const m = await import(`../../methods/${id}.mjs`);
	const pay = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "out", id, "results.json"), "utf8")).perImage.filter((r) => /kodim(0[1235678]|1[1-6]|2\d)|p-land/.test(r.name)).map((r) => r.payload);
	const vary = (p, k) => k === 0 ? p : /^style="--lqip:/.test(p) ? p.replace(/-?\d+/, (t) => String(+t - k)) : p.replace(/="([^"]*)"/, (_, v) => { const r = k % v.length; return `="${v.slice(r)}${v.slice(0, r)}"`; });
	const cell = (p) => p.startsWith("<") ? `<div class=w>${p}</div>` : m.element === "div" ? `<div class=w ${p}></div>` : `<img class=w ${p} src="${GIF}">`;
	return { css: m.css, body: Array.from({ length: COUNT }, (_, i) => cell(vary(pay[i % pay.length], Math.floor(i / pay.length)))).join(""), one: cell(pay[0]) };
}
async function cost(css, body) {
	const rows = [];
	for (let rep = 0; rep < 6; rep++) {
		const page = await browser.newPage({ viewport: { width: 3100, height: scroll ? 1000 : 2100 }, deviceScaleFactor: 1 });
		if (rate > 1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate });
		await page.setContent("<!doctype html><body></body>");
		if (scroll) { await page.setContent(html(css, body)); await page.evaluate(settle); await page.mouse.move(500, 500); }
		await browser.startTracing(page, { categories: ["toplevel", "devtools.timeline", "cc", "viz"] });
		if (scroll) for (let y = 0; y < 7200; y += 100) { await page.mouse.wheel(0, 100); await page.waitForTimeout(30); }
		else await page.setContent(html(css, body));
		await page.evaluate(settle);
		await page.screenshot({ type: "png" });
		const events = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
		const x = events.filter((e) => e.ph === "X");
		const sum = (f) => x.filter(f).reduce((s, e) => s + (e.tdur ?? 0) / 1000, 0);
		rows.push({ cpu: sum((e) => /RunTask$/.test(e.name)), raster: sum((e) => e.name === "RasterTask"), main: sum((e) => ["UpdateLayoutTree", "Layout", "PrePaint", "Paint", "Layerize", "Commit"].includes(e.name)) });
		await page.close();
	}
	rows.shift();
	const med = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(rows.length / 2)];
	return { cpu: med("cpu"), raster: med("raster"), main: med("main") };
}
async function edge(css, one) {
	const page = await browser.newPage({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 1 });
	await page.setContent(html(css.replace(/filter:blur\([^;}]*/g, "filter:none"), one));
	await page.evaluate(settle);
	const { data } = await sharp(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	let best = 0;
	for (const y of [20, 60, 100, 140]) for (let x = 1; x < 300; x++) for (let c = 0; c < 3; c++) best = Math.max(best, Math.abs(data[(y * 300 + x) * 3 + c] - data[(y * 300 + x - 1) * 3 + c]));
	return best;
}
const flat = await cost("", Array.from({ length: COUNT }, () => `<img class=w style="background:#789" src="${GIF}">`).join(""));
const PER = scroll ? 350 : COUNT;
console.log(`${scroll ? "scrolling 350 placeholders into view" : `${COUNT} placeholders at 300x200`}${rate > 1 ? `, CPU throttled ${rate}x` : ""}; thread CPU over a flat-colour page, per placeholder (median of 5)`);
console.log(`${"method".padEnd(34)} total ms  main thread µs  raster ms  edge`);
for (const id of args) {
	const m = await load(id);
	const r = await cost(m.css, m.body);
	console.log(`${id.padEnd(34)} ${((r.cpu - flat.cpu) / PER).toFixed(2).padStart(8)} ${(((r.main - flat.main) / PER) * 1000).toFixed(0).padStart(15)} ${((r.raster - flat.raster) / PER).toFixed(2).padStart(10)} ${m.css.includes("filter:blur") ? String(await edge(m.css, m.one)).padStart(5) : "    –"}`);
}
await browser.close();
