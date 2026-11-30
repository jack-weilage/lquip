// Probe 14: three-way trade-off (raw bytes / brotli / recalc µs per element) for unrolled, compact, compact+hoist, fast.
import { createRequire } from "node:module";
import { brotliCompressSync } from "node:zlib";
import { shoot, diff } from "./ident.mjs";
import { compact, unrolled, fast, pack, wordNames } from "./gridgen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
let seed = 11; const rnd = (n) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 * n) | 0;
const N = 200;
async function recalc(css, mk) {
	let best = 1e9;
	for (let rep = 0; rep < 3; rep++) {
		const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		await page.setContent(`<style>.b{float:left;width:150px;height:100px}</style><style>${css}</style><body></body>`);
		const get = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
		const m0 = await get();
		await page.evaluate((html) => { document.body.innerHTML = html; return document.body.offsetHeight; }, Array.from({ length: N }, () => `<div ${mk()} class=b></div>`).join(""));
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		const m1 = await get();
		best = Math.min(best, (m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1e6 / N);
		await page.close();
	}
	return best;
}
console.log("grid  profile  variant            raw     br   recalc µs/el   vs unrolled pixels");
for (const [W, H] of [[4, 3], [6, 4], [8, 6]]) for (const profile of ["shipped", "cone"]) {
	const payload = () => pack(Array.from({ length: W * H }, () => ({ l: rnd(16), a: rnd(8), b: rnd(8) })));
	const mk = () => `style="${payload().map((w, k) => `--${wordNames[k]}:${w}`).join(";")}"`;
	const samples = Array.from({ length: 24 }, payload);
	const carrier = (ws) => `style="${ws.map((w, k) => `--${wordNames[k]}:${w}`).join(";")};WH"`;
	const variants = { unrolled: unrolled(W, H, { profile }), compact: compact(W, H, { profile }), "compact+hoist": compact(W, H, { profile, hoist: true }), fast: fast(W, H, { profile }) };
	const ref = await shoot(browser, variants.unrolled, samples, { w: 192, h: 128, cols: 6, carrier });
	for (const [name, css] of Object.entries(variants)) {
		const d = name === "unrolled" ? { px: 0, max: 0 } : diff(ref, await shoot(browser, css, samples, { w: 192, h: 128, cols: 6, carrier }));
		console.log(`${(W + "x" + H).padEnd(5)} ${profile.padEnd(8)} ${name.padEnd(15)} ${String(css.length).padStart(6)} ${String(brotliCompressSync(Buffer.from(css)).length).padStart(6)} ${(await recalc(css, mk)).toFixed(0).padStart(10)}       diff ${d.px} px, max ${d.max}`);
	}
}
await browser.close();
