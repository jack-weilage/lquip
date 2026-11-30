// Shared helper: style-recalc cost (µs per element) of a stylesheet over N elements, CDP RecalcStyleDuration, best of `reps`.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
let browser;
export async function open() { browser ??= await chromium.launch(); return browser; }
export async function close() { await browser?.close(); browser = null; }
export const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
export async function recalc(css, cells, { reps = 4, N = cells.length } = {}) {
	await open();
	let best = Infinity;
	const html = cells.join("");
	for (let rep = 0; rep < reps; rep++) {
		const page = await browser.newPage({ viewport: { width: 2400, height: 3300 } });
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		await page.setContent(`<!doctype html><style>body{margin:0}img.w{display:inline-block;width:240px;height:160px;vertical-align:top}${css}</style><body></body>`);
		const get = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
		const m0 = await get();
		await page.evaluate((h) => { document.body.innerHTML = h; return document.body.offsetHeight; }, html);
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		const m1 = await get();
		best = Math.min(best, ((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1e6) / N);
		await page.close();
	}
	return best;
}
