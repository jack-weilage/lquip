// p06: rough paint-cost comparison (headless software raster!): 150 placeholders of 240x160 on one page,
// wall time of setContent + first frame + full-viewport screenshot, minus the same page with flat colours.
// Also: scroll re-raster cost approximated by a second screenshot after forcing invalidation (toggle a transform).
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ids = process.argv.slice(2);
const browser = await chromium.launch();
const N = 150;
async function run(css, cells) {
	const times = [];
	for (let rep = 0; rep < 4; rep++) {
		const page = await browser.newPage({ viewport: { width: 2400, height: 1650 }, deviceScaleFactor: 1 });
		const t0 = performance.now();
		await page.setContent(`<!doctype html><style>body{margin:0}.w,img.w{position:relative;display:inline-block;width:240px;height:160px;vertical-align:top}${css}</style>${cells}`);
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		await page.screenshot({ type: "jpeg", quality: 30 });
		const t1 = performance.now();
		// invalidate everything and paint again
		await page.evaluate(() => { document.body.style.paddingTop = "1px"; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
		await page.screenshot({ type: "jpeg", quality: 30 });
		const t2 = performance.now();
		if (rep) times.push([t1 - t0, t2 - t1]);
		await page.close();
	}
	const med = (k) => times.map((t) => t[k]).sort((a, b) => a - b)[1];
	return [med(0), med(1)];
}
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const flat = await run("", Array.from({ length: N }, () => `<img class=w style="background:#789" src="${GIF}">`).join(""));
console.log(`flat colour reference: first ${flat[0].toFixed(0)} ms, repaint ${flat[1].toFixed(0)} ms`);
for (const id of ids) {
	const m = await import(`../../methods/${id}.mjs`);
	const out = JSON.parse(await readFile(new URL(`../../out/${id}/results.json`, import.meta.url), "utf8"));
	const land = out.perImage.filter((r) => !/--p:1|--o:1/.test(r.payload) && !/portrait|kodim0[49]|kodim1[0789]/.test(r.name)).map((r) => r.payload);
	const cells = Array.from({ length: N }, (_, i) => { const p = land[i % land.length]; const sp = p.indexOf("<"); const attrs = sp === -1 ? p : p.slice(0, sp); const inner = sp === -1 ? "" : p.slice(sp); return m.element === "div" ? `<div class=w ${attrs}>${inner}</div>` : `<img class=w ${attrs} src="${GIF}">`; }).join("");
	const t = await run(m.css, cells);
	console.log(`${id.padEnd(30)} first ${(t[0] - flat[0]).toFixed(0).padStart(5)} ms  repaint ${(t[1] - flat[1]).toFixed(0).padStart(5)} ms  over flat, for ${N} placeholders (${((t[1] - flat[1]) / N).toFixed(2)} ms each)`);
}
await browser.close();
