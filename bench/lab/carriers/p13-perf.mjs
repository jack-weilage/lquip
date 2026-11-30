// Probe 13: style-recalc cost of decoders (1000 placeholders on one page), via CDP Performance metrics.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const methods = process.argv.slice(2);
const browser = await chromium.launch();
for (const id of methods) {
	const m = await import(`../../methods/${id}.mjs`);
	const out = JSON.parse(await (await import("node:fs/promises")).readFile(new URL(`../../out/${id}/results.json`, import.meta.url), "utf8"));
	const payloads = out.perImage.map((r) => r.payload);
	const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Performance.enable");
	let body = "";
	for (let i = 0; i < 1000; i++) body += `<img ${payloads[i % payloads.length]} width=120 height=80 src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">`;
	const t0 = Date.now();
	await page.setContent(`<style>img{width:120px;height:80px}${m.css}</style>${body}`);
	await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
	const wall = Date.now() - t0;
	const { metrics } = await cdp.send("Performance.getMetrics");
	const g = (n) => metrics.find((x) => x.name === n).value;
	console.log(`${id.padEnd(26)} recalcStyle ${(g("RecalcStyleDuration") * 1000).toFixed(0)} ms  layout ${(g("LayoutDuration") * 1000).toFixed(0)} ms  wall ${wall} ms  (1000 imgs)`);
	await page.close();
}
await browser.close();
