// Check 2: is a loaded image untouched? Pages with real images, with and without placeholder attrs + decoder css.
// Usage: bun check2.mjs [dpr=1] [methodFilter]
import { METHODS, SHORT, method, attrs, dataUrl, launch, raw, diffRect, crop, sharp, BENCH, OUT, HERE } from "./lib.mjs";
import { join } from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";
const DPR = +(process.argv[2] ?? 1);
const filter = process.argv[3];
const IMG = "kodim23", W = 512, H = 341;
const jpg = dataUrl(join(BENCH, "images/corpus/kodim23.jpg"));
// PNG with transparency: a soft-edged disc cut from the same photo, plus a fully transparent margin.
const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><radialGradient id="g"><stop offset="0.6" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><ellipse cx="${W / 2}" cy="${H / 2}" rx="${W * 0.45}" ry="${H * 0.45}" fill="url(#g)"/></svg>`);
const pngBuf = await sharp(join(BENCH, "images/corpus/kodim23.jpg")).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
const png = `data:image/png;base64,${pngBuf.toString("base64")}`;
// Opaque PNG with a hard 50%-alpha half: tests partially transparent pixels.
const half = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W / 2}" height="${H}" fill="#fff"/><rect x="${W / 2}" width="${W / 2}" height="${H}" fill="#fff" fill-opacity="0.5"/></svg>`);
const png50 = `data:image/png;base64,${(await sharp(join(BENCH, "images/corpus/kodim23.jpg")).ensureAlpha().composite([{ input: half, blend: "dest-in" }]).png().toBuffer()).toString("base64")}`;

const CELL = 440;
// kind: "opaque" = whole border box must be identical; "info" = placeholder is expected/observed to show.
const SC = [
	["block", "opaque", (a) => `<img ${a("display:block;width:384px;height:auto")} src="${jpg}" width="${W}" height="${H}">`],
	["inline-default", "opaque", (a) => `<p style="margin:0;font:16px/1.4 sans-serif">text <img ${a("")} src="${jpg}" width="192" height="128"> more text</p>`],
	["fractional", "opaque", (a) => `<img ${a("position:absolute;left:10.3px;top:7.7px;width:300.5px;height:200.3px")} src="${jpg}" width="${W}" height="${H}">`],
	["cover-300sq", "opaque", (a) => `<img ${a("display:block;width:300px;height:300px;object-fit:cover")} src="${jpg}" width="${W}" height="${H}">`],
	["contain-300sq", "info", (a) => `<img ${a("display:block;width:300px;height:300px;object-fit:contain")} src="${jpg}" width="${W}" height="${H}">`],
	["border-pad-radius", "info", (a) => `<img ${a("display:block;width:300px;height:auto;border:6px solid #c00;padding:10px;border-radius:24px")} src="${jpg}" width="${W}" height="${H}">`],
	["radius-only", "opaque", (a) => `<img ${a("display:block;width:300px;height:auto;border-radius:40px")} src="${jpg}" width="${W}" height="${H}">`],
	["shadow-outline", "opaque", (a) => `<img ${a("display:block;margin:30px;width:300px;height:auto;box-shadow:0 0 0 8px #06c,0 10px 20px 10px #0008;outline:4px dashed #0a0;outline-offset:12px")} src="${jpg}" width="${W}" height="${H}">`],
	["png-soft-alpha", "info", (a) => `<img ${a("display:block;width:384px;height:auto")} src="${png}" width="${W}" height="${H}">`],
	["png-half-50", "info", (a) => `<img ${a("display:block;width:384px;height:auto")} src="${png50}" width="${W}" height="${H}">`],
	["lazy-pending", "info", (a) => `<img ${a("display:block;width:384px;height:auto")} loading="lazy" src="http://hang.test/a.jpg" width="${W}" height="${H}">`],
	["pending-alt", "info", (a) => `<img ${a("display:block;width:384px;height:auto")} alt="A parrot on a branch" src="http://hang.test/b.jpg" width="${W}" height="${H}">`],
	["broken-alt", "info", (a) => `<img ${a("display:block;width:384px;height:auto")} alt="A parrot on a branch" src="http://broken.test/c.jpg" width="${W}" height="${H}">`],
	["broken-alt-inline", "info", (a) => `<p style="margin:0;font:16px/1.4 sans-serif">x <img ${a("")} alt="A parrot on a branch" src="http://broken.test/d.jpg"> y</p>`],
	["site-filter", "opaque", (a) => `<img class="gs" ${a("display:block;width:300px;height:auto")} src="${jpg}" width="${W}" height="${H}">`],
	["site-filter-lowspec", "opaque", (a) => `<figure style="margin:0"><img ${a("display:block;width:300px;height:auto")} src="${jpg}" width="${W}" height="${H}"></figure>`],
	["scaled-1.37", "opaque", (a) => `<img ${a("display:block;width:200px;height:auto;transform-origin:0 0;transform:scale(1.37)")} src="${jpg}" width="${W}" height="${H}">`],
	["rotated", "opaque", (a) => `<img ${a("display:block;margin:60px;width:260px;height:auto;transform:rotate(7deg)")} src="${jpg}" width="${W}" height="${H}">`],
];
const COLS = 4, ROWS = Math.ceil(SC.length / COLS);
function page(m, on) {
	const cells = SC.map(([name, , f], i) => {
		const a = (st) => attrs(m.payloads[IMG], st, on);
		return `<div style="position:absolute;left:${(i % COLS) * CELL}px;top:${Math.floor(i / COLS) * CELL}px;width:${CELL}px;height:${CELL}px;overflow:hidden">${f(a)}</div>`;
	}).join("\n");
	// A site rule with low specificity that a decoder's filter may override.
	return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#fff}img.gs{filter:grayscale(1)}figure img{filter:grayscale(1)}</style>${on ? `<style>${m.css}</style>` : ""}</head><body>${cells}</body></html>`;
}
const browser = await launch();
const results = {};
const dir = join(OUT, `c2-dpr${DPR}`); mkdirSync(dir, { recursive: true });
for (const id of METHODS) {
	if (filter && !id.includes(filter)) continue;
	const m = method(id);
	const shots = [];
	for (const on of [false, true]) {
		const ctx = await browser.newContext({ viewport: { width: COLS * CELL, height: ROWS * CELL }, deviceScaleFactor: DPR });
		const pg = await ctx.newPage();
		await pg.route("http://hang.test/**", () => {});
		await pg.route("http://broken.test/**", (r) => r.abort());
		await pg.setContent(page(m, on), { waitUntil: "domcontentloaded" });
		await pg.waitForFunction(() => [...document.images].filter((i) => !i.src.startsWith("http")).every((i) => i.complete && i.naturalWidth > 0));
		await pg.waitForTimeout(400);
		shots.push(await pg.screenshot({ type: "png" }));
		if (on) shots.push(await pg.evaluate(() => [...document.querySelectorAll("img")].map((i) => { const r = i.getBoundingClientRect(); const c = getComputedStyle(i); return { x: r.x, y: r.y, w: r.width, h: r.height, filter: c.filter.slice(0, 30), cw: i.clientWidth }; })));
		await ctx.close();
	}
	const [offPng, onPng, rects] = shots;
	const a = await raw(offPng), b = await raw(onPng);
	const row = {};
	for (let i = 0; i < SC.length; i++) {
		const cell = { x: (i % COLS) * CELL * DPR, y: Math.floor(i / COLS) * CELL * DPR, w: CELL * DPR, h: CELL * DPR };
		const d = diffRect(a, b, cell);
		row[SC[i][0]] = { kind: SC[i][1], mean: d.mean, max: d.max, differ: d.differ, share: d.share, rect: rects[i] };
	}
	results[id] = row;
	writeFileSync(join(dir, `${SHORT(id)}.on.png`), onPng);
	if (id === "baseline") writeFileSync(join(dir, `none.off.png`), offPng);
	const line = SC.map(([n, k]) => `${n}:${row[n].differ}${row[n].differ ? `(max${row[n].max})` : ""}`).join(" ");
	console.log(SHORT(id).padEnd(26), line);
}
await browser.close();
writeFileSync(join(OUT, `check2-dpr${DPR}.json`), JSON.stringify(results, null, 1));
