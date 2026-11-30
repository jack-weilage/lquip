// Probe 15: cost of lookup tables. if()-chain inside a typed @function vs paused-animation keyframes; bytes/entry and recalc time.
import { createRequire } from "node:module";
import { brotliCompressSync } from "node:zlib";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
let seed = 5; const rnd = (n) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 * n) | 0;
const hex = () => "#" + [0, 0, 0].map(() => rnd(256).toString(16).padStart(2, "0")).join("");
const N = 200;
async function run(css, mk, check) {
	let best = 1e9, ok;
	for (let rep = 0; rep < 3; rep++) {
		const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		await page.setContent(`<style>.b{float:left;width:60px;height:40px}</style><style>${css}</style><body></body>`);
		const get = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
		const m0 = await get();
		await page.evaluate((html) => { document.body.innerHTML = html; return document.body.offsetHeight; }, Array.from({ length: N }, (_, i) => `<div ${mk(i)} class=b></div>`).join(""));
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		const m1 = await get();
		best = Math.min(best, (m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1e6 / N);
		ok = await page.evaluate(check);
		await page.close();
	}
	return { best, ok };
}
console.log("entries  method                         css raw   br   B/entry(br)  recalc µs/el  (7 lookups per element)   sample");
for (const K of [4, 16, 64, 256, 1024]) {
	const pal = Array.from({ length: K }, hex);
	const bits = Math.log2(K);
	// (a) linear if() chain
	const ifFn = `@function --p(--I <number>){result:if(${pal.map((c, i) => (i < K - 1 ? `style(--I:${i}):${c}` : `else:${c}`)).join(";")})}`;
	// (b) two-level if(): range test on the high bits picks a sub-chain (16 entries per bucket)
	const B = 16;
	const two = K > B ? `@function --p(--I <number>){result:if(${Array.from({ length: K / B }, (_, b) => `${b < K / B - 1 ? `style(--I<${(b + 1) * B})` : "else"}:if(${pal.slice(b * B, b * B + B).map((c, i) => (i < B - 1 ? `style(--I:${b * B + i}):${c}` : `else:${c}`)).join(";")})`).join(";")})}` : null;
	const use = `.b{--n:attr(q type(*));background:${Array.from({ length: 6 }, (_, j) => `image(--p(mod(round(down,var(--n)/${K ** (j + 1)}),${K}))) ${j * 20}% 0/20% 100% no-repeat`).join(",")},--p(mod(var(--n),${K}))}`;
	const vals = Array.from({ length: N }, () => rnd(2 ** 26) * 2 ** Math.max(0, 7 * bits - 26) + rnd(2 ** Math.min(26, 7 * bits)));
	const mk = (i) => `q="${vals[i]}"`;
	const check = () => getComputedStyle(document.querySelector(".b")).backgroundColor;
	const want = (() => { const [r, g, b] = [1, 3, 5].map((o) => parseInt(pal[vals[0] % K].slice(o, o + 2), 16)); return `rgb(${r}, ${g}, ${b})`; })();
	for (const [name, fn] of [["if() chain in @function", ifFn], ["2-level if() (range then eq)", two]]) {
		if (!fn) continue;
		const css = fn + use;
		const r = await run(css, mk, check);
		const br = brotliCompressSync(Buffer.from(fn)).length;
		console.log(`${String(K).padStart(6)}   ${name.padEnd(30)} ${String(fn.length).padStart(7)} ${String(br).padStart(6)} ${(br / K).toFixed(1).padStart(8)}     ${r.best.toFixed(0).padStart(8)}        ${r.ok === want ? "correct" : `WRONG ${r.ok} want ${want}`}`);
	}
	// (c) paused animation, one lookup only (base colour), registered <color>, steps so no interpolation
	const kf = `@property --c{syntax:"<color>";inherits:false;initial-value:#000}@keyframes k{${pal.map((c, i) => `${(i / K * 100).toFixed(4).replace(/\.?0+$/, "")}%{--c:${c}}`).join("")}}.b{animation:k ${K}s step-end calc(attr(q type(<integer>))*-1s) paused;background:var(--c)}`;
	const vals2 = Array.from({ length: N }, () => rnd(K));
	const r = await run(kf, (i) => `q="${vals2[i]}"`, check);
	const want2 = (() => { const [rr, g, b] = [1, 3, 5].map((o) => parseInt(pal[vals2[0]].slice(o, o + 2), 16)); return `rgb(${rr}, ${g}, ${b})`; })();
	const br = brotliCompressSync(Buffer.from(kf)).length;
	console.log(`${String(K).padStart(6)}   ${"paused @keyframes (1 lookup)".padEnd(30)} ${String(kf.length).padStart(7)} ${String(br).padStart(6)} ${(br / K).toFixed(1).padStart(8)}     ${r.best.toFixed(0).padStart(8)}        ${r.ok === want2 ? "correct" : `WRONG ${r.ok} want ${want2}`}`);
}
await browser.close();
