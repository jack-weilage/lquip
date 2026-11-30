// Can the blur be rastered cheaply? Variants of the font2 decoder's ::before rule, measured three ways on a page of
// 100 placeholders (300x200, the 4-character tier, a different payload each):
//   cost     thread CPU summed over every process and thread (renderer main, raster workers, compositor, viz),
//            minus a flat-colour page, per placeholder; RasterTask alone; wall time until a screenshot returns
//   diff     mean / max absolute difference (0..255) of the picture against the unmodified decoder
//   edge     with the blur removed, the largest one-pixel step across a row of one placeholder: a hard cell edge
//            gives a large step, a layer that was rastered small and scaled up gives a small one
//   bun bench/lab/font3/p03-lowres.mjs [method-id]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, sharp } from "../font2/lib.mjs";
const id = process.argv[2] ?? "lab-font2-n4";
const COUNT = 100;
const base = (await import(`../../methods/${id}.mjs`)).css;
const pay = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "out", id, "results.json"), "utf8")).perImage.filter((r) => /kodim(0[1235678]|1[1-6]|2\d)|p-land/.test(r.name)).map((r) => r.payload);
const rot = (p, k) => p.replace(/="([^"]*)"/, (_, v) => { const r = k % v.length; return `="${v.slice(r)}${v.slice(0, r)}"`; });
const cells = Array.from({ length: COUNT }, (_, i) => `<div class=w ${rot(pay[i % pay.length], Math.floor(i / pay.length))}></div>`).join("");
const add = (decl, extra = "") => base.replace(/(;filter:blur\([^}]*)\}/, `$1;${decl}}`) + extra;
const SCALE = /scale:tan\(atan2\(([^;]*)\)\);/;
const late = (ms, hint = "will-change:transform;") => base.replace(SCALE, (m, a) => `${hint}scale:var(--lqs);opacity:var(--lqo);animation:lql 1ms ${ms}ms both;--lqt:tan(atan2(${a}));`) + `@property --lqs{syntax:"<number>";inherits:false;initial-value:1}@property --lqo{syntax:"<number>";inherits:false;initial-value:0.004}@keyframes lql{to{--lqs:var(--lqt);--lqo:1}}`;
const VARIANTS = {
	"as shipped in the study": base,
	"will-change:transform": add("will-change:transform"),
	"will-change:filter": add("will-change:filter"),
	"translateZ(0)": add("transform:translateZ(0)"),
	"scale set by a 1ms step animation + will-change": add("will-change:transform;animation:lqg 1ms steps(1,jump-none) both", "@keyframes lqg{from{scale:1}}"),
	"perspective instead of scale": base.replace(SCALE, (m, a) => `transform:perspective(1000px) translateZ(calc(1000px*(1 - 1/tan(atan2(${a})))));`),
	"perspective + will-change": add("will-change:transform").replace(SCALE, (m, a) => `transform:perspective(1000px) translateZ(calc(1000px*(1 - 1/tan(atan2(${a})))));`),
	// The layer is rastered once at scale 1 (16 px cells), then a registered custom property flips the scale on the
	// main thread. With will-change:transform Chromium keeps the tiles it has and stretches them.
	"late scale 60ms (registered property) + will-change": late(60),
	"late scale 150ms (registered property) + will-change": late(150),
	"late scale 150ms, no will-change": late(150, ""),
};
// Nested boxes: an inner element carries the payload. It is the layer that is rastered small and stretched; its own
// ::before holds the text and the blur, so the blur is painted into the small tiles instead of at screen size.
const KEYF = base.match(/filter:blur\([^)]*\) (url\([^}]*\))\}/)[1];
const FONT = base.match(/@font-face\{[^}]*\}/)[0];
const nested = ({ ms = 60, hint = "will-change:transform;", lateScale = true, cell = 16 } = {}) => {
	const names = "abcdefghijklmnopqrstuvwxyz", bw = 3, bh = 2, sigma = 0.85;
	const S = `.w>i:is(${[...names].map((n) => `[${n}]`).join(",")})`;
	const scale = `tan(atan2(100cqw,var(--w)*${bw * cell}px))`;
	return `${FONT}.w{position:relative;container-type:inline-size;overflow:hidden;isolation:isolate}
${S}{all:initial;position:absolute;left:0;top:0;z-index:-1;width:calc((var(--w) + .5)*${bw * cell}px);transform-origin:0 0;${hint}${lateScale ? `scale:var(--lqs);opacity:var(--lqo);animation:lql 1ms ${ms}ms both;--lqt:${scale}` : `scale:${scale}`}}
${S}::before{all:initial;display:block;forced-color-adjust:none;font:${bh * cell}px/1 q;white-space:pre-wrap;line-break:anywhere;direction:ltr;filter:blur(${+(sigma * cell).toFixed(2)}px) ${KEYF}}
@property --lqs{syntax:"<number>";inherits:false;initial-value:1}@property --lqo{syntax:"<number>";inherits:false;initial-value:0.004}@keyframes lql{to{--lqs:var(--lqt);--lqo:1}}
${[...names].map((n, i) => `.w>i[${n}]{--w:${i + 1}}.w>i[${n}]::before{content:attr(${n})/""}`).join("")}`;
};
const NESTED = { "nested, static scale": nested({ lateScale: false, hint: "" }), "nested, static scale + will-change": nested({ lateScale: false }), "nested, late scale 60ms + will-change": nested(), "nested, late scale 60ms + will-change, 8px cells": nested({ cell: 8 }) };
const nestedCells = cells.replace(/<div class=w ([^>]*)><\/div>/g, "<div class=w><i $1></i></div>");
if (process.argv[3]) for (const k of Object.keys(VARIANTS)) if (!k.includes(process.argv[3]) && k !== "as shipped in the study") delete VARIANTS[k];
const browser = await chromium.launch();
const html = (css, body) => `<!doctype html><style>body{margin:0}.w{display:inline-block!important;width:300px;height:200px;vertical-align:top}${css}</style>${body}`;
async function cost(css, body) {
	const rows = [];
	for (let rep = 0; rep < 6; rep++) {
		const page = await browser.newPage({ viewport: { width: 3100, height: 2100 }, deviceScaleFactor: 1 });
		await page.setContent("<!doctype html><body></body>");
		await browser.startTracing(page, { categories: ["toplevel", "devtools.timeline", "cc", "viz"] });
		const t0 = performance.now();
		await page.setContent(html(css, body));
		await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 400))));
		const shot = await page.screenshot({ type: "png" });
		const wall = performance.now() - t0;
		const events = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
		const top = events.filter((e) => e.ph === "X" && /RunTask$/.test(e.name) && e.tdur != null);
		rows.push({ wall, cpu: top.reduce((s, e) => s + e.tdur / 1000, 0), raster: events.filter((e) => e.ph === "X" && e.name === "RasterTask").reduce((s, e) => s + (e.tdur ?? e.dur) / 1000, 0), shot });
		await page.close();
	}
	rows.shift();
	const med = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(rows.length / 2)];
	return { wall: med("wall"), cpu: med("cpu"), raster: med("raster"), shot: rows[0].shot };
}
async function edge(css) {
	const page = await browser.newPage({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 1 });
	await page.setContent(html(css.replace(/filter:blur\([^;}]*/g, "filter:none"), `<div class=w ${pay[0]}></div>`));
	await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 400))));
	const { data } = await sharp(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	let best = 0;
	for (const y of [20, 60, 100, 140]) for (let x = 1; x < 300; x++) for (let c = 0; c < 3; c++) best = Math.max(best, Math.abs(data[(y * 300 + x) * 3 + c] - data[(y * 300 + x - 1) * 3 + c]));
	return best;
}
async function edgeNested(css) {
	const page = await browser.newPage({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 1 });
	await page.setContent(html(css.replace(/filter:blur\([^;}]*/g, "filter:none"), `<div class=w><i ${pay[0]}></i></div>`));
	await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 400))));
	const { data } = await sharp(await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	let best = 0;
	for (const y of [20, 60, 100, 140]) for (let x = 1; x < 300; x++) for (let c = 0; c < 3; c++) best = Math.max(best, Math.abs(data[(y * 300 + x) * 3 + c] - data[(y * 300 + x - 1) * 3 + c]));
	return best;
}
const raw = async (png) => (await sharp(png).removeAlpha().raw().toBuffer());
const flat = await cost("", Array.from({ length: COUNT }, () => `<div class=w style="background:#789"></div>`).join(""));
let ref;
console.log(`${id}: ${COUNT} placeholders. flat page: cpu ${flat.cpu.toFixed(0)} ms, wall ${flat.wall.toFixed(0)} ms`);
for (const [label, css] of Object.entries(VARIANTS)) {
	const r = await cost(css, cells);
	const px = await raw(r.shot);
	ref ??= px;
	let sum = 0, max = 0;
	for (let i = 0; i < px.length; i++) { const d = Math.abs(px[i] - ref[i]); sum += d; if (d > max) max = d; }
	console.log(`${label.padEnd(50)} cpu ${((r.cpu - flat.cpu) / COUNT).toFixed(2).padStart(6)} ms/el  raster ${((r.raster - flat.raster) / COUNT).toFixed(2).padStart(6)}  wall ${((r.wall - flat.wall) / COUNT).toFixed(2).padStart(6)} ms/el | diff ${(sum / px.length).toFixed(2)}/${max} | edge ${await edge(css)}`);
}
for (const [label, css] of Object.entries(NESTED)) {
	const r = await cost(css, nestedCells);
	const px = await raw(r.shot);
	let sum = 0, max = 0;
	for (let i = 0; i < px.length; i++) { const d = Math.abs(px[i] - ref[i]); sum += d; if (d > max) max = d; }
	console.log(`${label.padEnd(50)} cpu ${((r.cpu - flat.cpu) / COUNT).toFixed(2).padStart(6)} ms/el  raster ${((r.raster - flat.raster) / COUNT).toFixed(2).padStart(6)}  wall ${((r.wall - flat.wall) / COUNT).toFixed(2).padStart(6)} ms/el | diff ${(sum / px.length).toFixed(2)}/${max} | edge ${await edgeNested(css)}`);
}
await browser.close();
