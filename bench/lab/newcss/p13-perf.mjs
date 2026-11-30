// Probe 13: style-recalc cost of @function decoders vs unrolled ones (CDP RecalcStyleDuration for N elements).
import { createRequire } from "node:module";
import * as d from "./decoders.mjs";
import { compact, unrolled, pack, wordNames, CPW } from "./gridgen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
const N = 200;
async function time(css, mkAttrs, label) {
	const runs = [];
	for (let rep = 0; rep < 3; rep++) {
		const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		const els = Array.from({ length: N }, (_, i) => `<div ${mkAttrs(i)} class=b></div>`).join("");
		await page.setContent(`<style>.b{float:left;width:150px;height:100px}</style><style>${css}</style><body></body>`);
		const m0 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
		await page.evaluate((html) => { document.body.innerHTML = html; return document.body.offsetHeight; }, els);
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		const m1 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
		runs.push((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000);
		await page.close();
	}
	const best = Math.min(...runs);
	console.log(`${label.padEnd(44)} recalc ${best.toFixed(1).padStart(7)} ms / ${N} elements = ${(best / N * 1000).toFixed(0).padStart(6)} µs each   (css ${css.length}B)`);
}
let seed = 3; const rnd = (n) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 * n) | 0;
const lq = (i) => `style="--lqip:${rnd(2 ** 20) - 2 ** 19}"`;
await time(d.shipped, lq, "baseline shipped (3x2)");
await time(d.minified, lq, "baseline minified");
await time(d.fnPlain, lq, "baseline fnPlain");
await time(d.fnExact, lq, "baseline fnExact");
await time(d.fnExactAttr, () => `q="${rnd(2 ** 20)}"`, "baseline fnExactAttr");
for (const [W, H] of [[6, 4], [8, 6]]) for (const profile of ["shipped", "cone"]) {
	const mk = () => `style="${pack(Array.from({ length: W * H }, () => ({ l: rnd(16), a: rnd(8), b: rnd(8) }))).map((w, k) => `--${wordNames[k]}:${w}`).join(";")}"`;
	await time(unrolled(W, H, { profile }), mk, `grid ${W}x${H} ${profile} unrolled`);
	await time(compact(W, H, { profile }), mk, `grid ${W}x${H} ${profile} compact (lazy macros)`);
	await time(compact(W, H, { profile, hoist: true }), mk, `grid ${W}x${H} ${profile} compact + typed hoist`);
}
await browser.close();
