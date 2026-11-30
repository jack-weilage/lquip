// Does the low-res raster trick hold up? Each line: the picture against the study's decoder (mean / max absolute
// difference, 0..255) and "edge" with the blur switched off (about 55: rastered at screen size; 10 to 20: a small
// raster stretched). 12 placeholders of the 4-character tier.
//   bun bench/lab/font3/p05-lowres-robust.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, sharp } from "../font2/lib.mjs";
import { lowresCss } from "./lowres.mjs";
const src = await import("../../methods/lab-font2-n4.mjs");
const url = src.css.match(/@font-face\{[^}]*src:url\(([^)]*)\)/)[1];
const pay = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "out", "lab-font2-n4", "results.json"), "utf8")).perImage.filter((r) => /kodim(0[1235678]|1[1-6])/.test(r.name)).map((r) => r.payload).slice(0, 12);
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const browser = await chromium.launch();
const noBlur = (css) => css.replace(/filter:blur\([^;}]*/g, "filter:none");
const wrap = (p, low) => low ? `<div class=w><i ${p}></i></div>` : `<div class=w ${p}></div>`;
const page0 = (css, low, extra = "", w = "300px", h = "200px") => `<!doctype html><style>body{margin:0}.w{display:inline-block!important;width:${w};height:${h};aspect-ratio:3/2;vertical-align:top}${css}${extra}</style>${pay.map((p) => wrap(p, low)).join("")}`;
const settle = (ms) => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), ms));
async function shot(html, { rate = 1, dpr = 1, width = 1300, height = 700, act, wait = 500 } = {}) {
	const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
	if (rate > 1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate });
	await page.setContent(html);
	await page.evaluate(() => document.fonts.ready);
	await page.evaluate(settle, wait);
	if (act) { await act(page); await page.evaluate(settle, 300); }
	const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	return { data, w: info.width, h: info.height };
}
const diff = (a, b) => { let s = 0, m = 0; for (let i = 0; i < a.data.length; i++) { const d = Math.abs(a.data[i] - b.data[i]); s += d; if (d > m) m = d; } return `${(s / a.data.length).toFixed(2)}/${m}`; };
const edge = (a, scale = 1) => { let best = 0; for (const y of [20, 60, 100, 140]) for (let x = 1; x < 300 * scale; x++) for (let c = 0; c < 3; c++) best = Math.max(best, Math.abs(a.data[(y * scale * a.w + x) * 3 + c] - a.data[(y * scale * a.w + x - 1) * 3 + c])); return best; };
async function line(label, lowCss, opts = {}, pageOpts = []) {
	const ref = await shot(page0(src.css, false, ...pageOpts), opts);
	const low = await shot(page0(lowCss, true, ...pageOpts), opts);
	const e = await shot(page0(noBlur(lowCss), true, ...pageOpts), opts);
	console.log(`${label.padEnd(58)} diff ${diff(low, ref).padStart(8)}   edge ${String(edge(e, opts.dpr ?? 1)).padStart(3)}`);
}
const css = (o = {}) => lowresCss({ url, bw: 3, bh: 2, sigma: 0.85, ...o });
for (const rate of process.argv.includes("--quick") ? [] : [1, 6]) for (const delay of [0, 16, 30, 60, 120]) await line(`delay ${delay} ms, CPU ${rate}x`, css({ delay }), { rate });
await line("cell 4 px", css({ cell: 4 }));
await line("cell 16 px", css({ cell: 16 }));
await line("scrolled 30000 px away and back", css(), { act: async (p) => { await p.evaluate(() => scrollTo(0, 30000)); await p.evaluate(settle, 600); await p.evaluate(() => scrollTo(0, 0)); } }, ["body{height:40000px}"]);
await line("fluid width, viewport resized 1300 -> 900", css(), { act: (p) => p.setViewportSize({ width: 900, height: 700 }) }, ["", "24%", "auto"]);
await line("fluid width, viewport resized 700 -> 1300", css(), { width: 700, act: (p) => p.setViewportSize({ width: 1300, height: 700 }) }, ["", "24%", "auto"]);
await line("page zoom 2 (html{zoom:2})", css(), { width: 2600, height: 1400 }, ["html{zoom:2}"]);
await line("*{animation:none!important}", css(), {}, ["*,*::before,*::after{animation:none!important}"]);
await line("prefers-reduced-motion rule that zeroes durations", css(), {}, ["*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important}"]);
await line("display toggled off and on after load", css(), { act: async (p) => { await p.evaluate(() => { document.body.style.display = "none"; }); await p.evaluate(settle, 100); await p.evaluate(() => { document.body.style.display = ""; }); } });
// placeholders that start below the fold. `view: true` ties the jump to a view timeline on the wrapper instead:
// it keeps far-away placeholders small until they scroll in, but costs main-thread time on every scroll frame.
const below = ["body{padding-top:3000px;height:8000px}"];
const wheel = (step, gap) => async (p) => { for (let y = 0; y < 3000; y += step) { await p.mouse.wheel(0, step); await p.waitForTimeout(gap); } await p.evaluate(() => scrollTo(0, 3000)); };
await line("below the fold, timer only, wheel 100 px / 30 ms", css(), { act: wheel(100, 30) }, below);
await line("below the fold, timer + view timeline, wheel 100/30", css({ view: true }), { act: wheel(100, 30) }, below);
await line("below the fold, timer only, jump", css(), { act: (p) => p.evaluate(() => scrollTo(0, 3000)) }, below);
const far = ["body{padding-top:30000px;height:40000px}"];
const wheelFar = async (p) => { await p.evaluate(() => scrollTo(0, 28800)); await p.waitForTimeout(200); for (let y = 0; y < 1200; y += 100) { await p.mouse.wheel(0, 100); await p.waitForTimeout(30); } await p.evaluate(() => scrollTo(0, 30000)); };
await line("30000 px below at load, timer only, wheel in", css(), { act: wheelFar }, far);
await line("30000 px below at load, timer + view timeline, wheel in", css({ view: true }), { act: wheelFar }, far);
await line("30000 px below at load, timer + view timeline, jump", css({ view: true }), { act: (p) => p.evaluate(() => scrollTo(0, 30000)) }, far);
// real image on top: the page must look exactly as it does without the decoder
const img = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="rgb(40,120,90)"/><circle cx="150" cy="100" r="60" fill="rgb(230,200,40)"/></svg>')}`;
const withImg = (c, low) => `<!doctype html><style>body{margin:0}.w{display:inline-block!important;width:300px;vertical-align:top}.w img{display:block;width:100%;height:auto}${c}</style>${pay.map((p) => (low ? `<div class=w><i ${p}></i><img src="${img}" width=300 height=200></div>` : `<div class=w><img src="${img}" width=300 height=200></div>`)).join("")}`;
console.log(`${"opaque image loaded on top, against no decoder".padEnd(58)} diff ${diff(await shot(withImg(css(), true)), await shot(withImg("", false))).padStart(8)}`);
await browser.close();
