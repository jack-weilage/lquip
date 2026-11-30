// Check 3: layout robustness. Every condition renders each test payload twice in the same context: the font2 wrapper
// and a control <img> showing the reference render (captured once in a neutral page at 384 CSS px, DPR 3).
// Error = |font2 - control| on the 0..255 scale, per channel. "floor" rows show the control's own resampling error.
// usage: bun c3-layout.mjs [group ...]
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, items, esc, OUT, sharp, raw, rawAt, diff } from "./lib.mjs";
mkdirSync(`${OUT}/c3`, { recursive: true });
const groups = process.argv.slice(2);
const n24 = await items("lab-font2-n24", "corpus"), n96 = await items("lab-font2-n96", "corpus"), n6 = await items("lab-font2-n6", "corpus");
const pick = (set, name) => set.items.find((i) => i.name === name);
const CSS = n24.css;
// synthetic extreme aspects (random payloads over the alphabet, grid as the encoder would choose for N=24)
let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const AL = [...Array(94)].map((_, i) => String.fromCharCode(0x21 + i)).filter((c) => !'"&<>'.includes(c));
const rand = (n) => Array.from({ length: n }, () => AL[Math.floor(rnd() * AL.length)]).join("");
const T = [
	{ id: "n24-3:2", ...pick(n24, "kodim03") }, { id: "n24-2:3", ...pick(n24, "kodim04") }, { id: "n24-2.4:1", ...pick(n24, "p-wide-2") }, { id: "n24-1:1", ...pick(n24, "p-square-3") },
	{ id: "n96-3:2", ...pick(n96, "kodim23") }, { id: "n96-2:3", ...pick(n96, "p-portrait-1") }, { id: "n6-3:2", ...pick(n6, "kodim05") },
	{ id: "rand-1:3", attr: "b", text: rand(18), w: 100, h: 300 }, { id: "rand-3:1", attr: "g", text: rand(28), w: 300, h: 100 },
];
const NAV = "http://localhost/p";
async function open(browser, html, ctxOpts = {}, refs) {
	const ctx = await browser.newContext({ viewport: { width: 1700, height: 900 }, deviceScaleFactor: 1, ...ctxOpts });
	const page = await ctx.newPage();
	await page.route("http://localhost/**", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/p") return r.fulfill({ contentType: "text/html", body: html }); const m = u.pathname.match(/^\/ref\/(\d+)\.png$/); if (m && refs) return r.fulfill({ contentType: "image/png", body: refs[+m[1]] }); return r.fulfill({ status: 404, body: "" }); });
	await page.goto(NAV); await page.evaluate(() => document.fonts.ready);
	await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
	return { ctx, page };
}
// reference renders
const b0 = await chromium.launch();
const refs = [];
{
	const html = `<!doctype html><meta charset=utf-8><style>html,body{margin:0;background:#fff}${CSS}</style>${T.map((t) => `<div class=t ${t.attr}="${esc(t.text)}" style="width:384px;aspect-ratio:${t.w}/${t.h};margin:8px"></div>`).join("")}`;
	const { ctx, page } = await open(b0, html, { deviceScaleFactor: 3 });
	for (const el of await page.$$(".t")) refs.push(await el.screenshot());
	await ctx.close();
	refs.forEach((r, i) => writeFileSync(`${OUT}/c3/ref-${T[i].id.replace(/[:.]/g, "_")}.png`, r));
}
const results = [];
/** cond: { label, width (css px), args, ctx, htmlStyle, wrap: (inner)=>html, sizeStyle:(t,width)=>css, extraCss, media, after } */
async function cond(browser, c) {
	const width = c.width ?? 384;
	const size = c.sizeStyle ?? ((t, w) => `width:${w}px;aspect-ratio:${t.w}/${t.h}`);
	const wrap = c.wrap ?? ((x) => x);
	const rows = T.map((t, i) => `<div class=row>${wrap(`<div class=t ${t.attr}="${esc(t.text)}" style="${size(t, width)}"></div>`)}${wrap(`<img class=c src="/ref/${i}.png" style="display:block;${size(t, width)}">`)}</div>`).join("\n");
	const html = `<!doctype html><html${c.htmlAttr ?? ""}><head><meta charset=utf-8><style>html,body{margin:0;background:#fff}.row{display:flex;gap:16px;margin:8px;align-items:flex-start}.row>*{flex:none}${CSS}${c.extraCss ?? ""}</style></head><body>${rows}</body></html>`;
	const { ctx, page } = await open(browser, html, c.ctx ?? {}, refs);
	if (c.media) await page.emulateMedia(c.media);
	if (c.after) await c.after(page);
	const dpr = await page.evaluate(() => devicePixelRatio);
	const shot = await page.screenshot({ fullPage: true });
	const meta = await sharp(shot).metadata();
	const boxes = await page.evaluate(() => [...document.querySelectorAll(".row")].map((r) => [".t", ".c"].map((s) => { const b = r.querySelector(s).getBoundingClientRect(); return { x: b.x + scrollX, y: b.y + scrollY, w: b.width, h: b.height }; })));
	const scaleShot = dpr;
	let worst = null; const per = [];
	for (let i = 0; i < T.length; i++) {
		const [bt, bc] = boxes[i].map((b) => ({ x: Math.round(b.x * scaleShot), y: Math.round(b.y * scaleShot), w: Math.round(b.w * scaleShot), h: Math.round(b.h * scaleShot) }));
		const sizeDiff = Math.abs(boxes[i][0].w - boxes[i][1].w) > 1 || Math.abs(boxes[i][0].h - boxes[i][1].h) > 1;
		let d;
		if (bt.w < 2 || bt.h < 2) d = { mean: 255, max: 255, note: `font2 box ${boxes[i][0].w.toFixed(1)}x${boxes[i][0].h.toFixed(1)} vs control ${boxes[i][1].w.toFixed(1)}x${boxes[i][1].h.toFixed(1)}` };
		else if (bt.x < 0 || bt.y < 0 || bt.x + bt.w > meta.width || bt.y + bt.h > meta.height || bc.x + bc.w > meta.width || bc.y + bc.h > meta.height) d = { mean: NaN, max: NaN, note: "box outside screenshot" };
		else if (sizeDiff) { d = diff(await rawAt(shot, bt, 96, 96), await rawAt(shot, bc, 96, 96)); d.note = `BOX SIZE DIFFERS font2 ${boxes[i][0].w.toFixed(1)}x${boxes[i][0].h.toFixed(1)} vs control ${boxes[i][1].w.toFixed(1)}x${boxes[i][1].h.toFixed(1)}`; }
		else { const w = Math.min(bt.w, bc.w), h = Math.min(bt.h, bc.h); d = diff(await raw(shot, { ...bt, w, h }), await raw(shot, { ...bc, w, h })); const k = Math.ceil(Math.max(2, dpr * 2, 0.006 * Math.max(w, h))); if (w > 4 * k && h > 4 * k) d.maxIn = diff(await raw(shot, { x: bt.x + k, y: bt.y + k, w: w - 2 * k, h: h - 2 * k }), await raw(shot, { x: bc.x + k, y: bc.y + k, w: w - 2 * k, h: h - 2 * k })).max; }
		per.push({ id: T[i].id, ...d });
		if (!worst || !(d.mean <= worst.d.mean)) worst = { i, d, bt, bc };
	}
	const means = per.map((p) => p.mean), maxes = per.map((p) => p.max);
	const r = { label: c.label, dpr, mean: +(means.reduce((a, b) => a + b, 0) / means.length).toFixed(2), worstMean: Math.max(...means.map((m) => (Number.isNaN(m) ? 999 : m))), max: Math.max(...maxes.map((m) => (Number.isNaN(m) ? 999 : m))), maxInterior: Math.max(...per.map((p) => p.maxIn ?? p.max).map((m) => (Number.isNaN(m) ? 999 : m))), worstId: per[worst.i].id, notes: [...new Set(per.map((p) => p.note).filter(Boolean))].slice(0, 2).join("; ") };
	results.push(r);
	console.log(`${c.label.padEnd(58)} mean ${String(r.mean).padStart(6)}  worst-item mean ${String(r.worstMean).padStart(6)}  max ${String(r.max).padStart(4)} (interior ${String(r.maxInterior).padStart(3)})  worst ${r.worstId} ${r.notes}`);
	if (r.worstMean > 3 || c.save) {
		// save the worst pair (font2 | control)
		try { const b = worst.bt, cc = worst.bc; const x0 = Math.max(0, Math.min(b.x, cc.x)), y0 = Math.max(0, Math.min(b.y, cc.y)); const x1 = Math.min(meta.width, Math.max(b.x + b.w, cc.x + cc.w) + 4), y1 = Math.min(meta.height, Math.max(b.y + b.h, cc.y + cc.h) + 4); await sharp(shot).extract({ left: x0, top: y0, width: Math.max(8, x1 - x0), height: Math.max(8, y1 - y0) }).resize({ width: Math.min(900, Math.max(8, x1 - x0)), withoutEnlargement: true }).png().toFile(`${OUT}/c3/worst-${c.label.replace(/[^a-z0-9.]+/gi, "-").slice(0, 70)}.png`); } catch (e) { console.log("  (could not save)", String(e).slice(0, 80)); }
	}
	await ctx.close();
	return r;
}
const want = (g) => !groups.length || groups.includes(g);
const anc = (style) => (x) => `<div style="${style}">${x}</div>`;
if (want("size")) {
	for (const w of [384, 80, 97, 120, 160, 213, 333.33, 640, 1000, 1600]) await cond(b0, { label: `size: width ${w}px dpr1${w === 384 ? " (floor)" : ""}`, width: w });
	for (const dpr of [1.5, 2, 3]) await cond(b0, { label: `size: dpr ${dpr}, width 384`, ctx: { deviceScaleFactor: dpr } });
	for (const dpr of [1.5, 3]) await cond(b0, { label: `size: dpr ${dpr}, width 97`, width: 97, ctx: { deviceScaleFactor: dpr } });
	for (const z of [0.5, 0.9, 1.1, 1.25, 1.5, 2, 3]) await cond(b0, { label: `zoom: html{zoom:${z}}, width 240`, width: 240, extraCss: `html{zoom:${z}}` });
	for (const off of [0.25, 0.5, 0.37]) await cond(b0, { label: `fractional offset ${off}px`, width: 300.5, wrap: anc(`margin-left:${off}px;margin-top:${off}px`) });
}
if (want("ctx")) {
	const fixed = (t, w) => `width:${w}px;aspect-ratio:${t.w}/${t.h}`;
	await cond(b0, { label: "ctx: flex item (flex:none, explicit width)", width: 300, wrap: (x) => `<div style="display:flex">${x}</div>` });
	await cond(b0, { label: "ctx: flex item flex:1 in 300px container", width: 300, wrap: (x) => `<div style="display:flex;width:300px">${x}</div>`, sizeStyle: (t) => `flex:1;aspect-ratio:${t.w}/${t.h}` });
	await cond(b0, { label: "ctx: flex column, align-items:flex-start, no width", width: 300, wrap: (x) => `<div style="display:flex;flex-direction:column;align-items:flex-start;width:300px">${x}</div>`, sizeStyle: (t) => `height:${Math.round((300 * t.h) / t.w)}px;aspect-ratio:${t.w}/${t.h}` });
	await cond(b0, { label: "ctx: grid 1fr cell (stretch)", width: 300, wrap: (x) => `<div style="display:grid;grid-template-columns:300px">${x}</div>`, sizeStyle: (t) => `aspect-ratio:${t.w}/${t.h}` });
	await cond(b0, { label: "ctx: grid cell justify-self:start, height given", width: 300, wrap: (x) => `<div style="display:grid;grid-template-columns:300px;justify-items:start">${x}</div>`, sizeStyle: (t) => `height:${Math.round((300 * t.h) / t.w)}px;aspect-ratio:${t.w}/${t.h}` });
	await cond(b0, { label: "ctx: inline-block with explicit width", width: 300, extraCss: ".t,.c{display:inline-block!important}" });
	await cond(b0, { label: "ctx: inline-block, height + aspect-ratio only", width: 300, extraCss: ".t,.c{display:inline-block!important}", sizeStyle: (t) => `height:${Math.round((300 * t.h) / t.w)}px;aspect-ratio:${t.w}/${t.h}` });
	await cond(b0, { label: "ctx: table cell 300px, wrapper width:100%", width: 300, wrap: (x) => `<table style="border-collapse:collapse;table-layout:fixed;width:300px"><tr><td style="padding:0">${x}</td></tr></table>`, sizeStyle: (t) => `width:100%;aspect-ratio:${t.w}/${t.h}` });
	await cond(b0, { label: "ctx: table cell auto layout, wrapper width auto", width: 300, wrap: (x) => `<table style="border-collapse:collapse"><tr><td style="padding:0">${x}</td></tr></table>`, sizeStyle: (t) => `height:${Math.round((300 * t.h) / t.w)}px;aspect-ratio:${t.w}/${t.h}` });
	await cond(b0, { label: "ctx: float:left, height + aspect-ratio only", width: 300, wrap: (x) => `<div style="display:flow-root">${x}</div>`, sizeStyle: (t) => `float:left;height:${Math.round((300 * t.h) / t.w)}px;aspect-ratio:${t.w}/${t.h}` });
	await cond(b0, { label: "ctx: position:absolute, height + aspect-ratio only", width: 300, wrap: (x) => `<div style="position:relative;width:300px;height:460px">${x}</div>`, sizeStyle: (t) => `position:absolute;height:${Math.round((300 * t.h) / t.w)}px;aspect-ratio:${t.w}/${t.h}` });
	await cond(b0, { label: "ctx: width:fit-content, height given", width: 300, sizeStyle: (t) => `width:fit-content;height:${Math.round((300 * t.h) / t.w)}px;aspect-ratio:${t.w}/${t.h}` });
	await cond(b0, { label: "ctx: border 5px + padding 10px on the wrapper", width: 300, sizeStyle: (t, w) => `width:${w}px;aspect-ratio:${t.w}/${t.h};border:5px solid #f0f;padding:10px;box-sizing:content-box` });
	await cond(b0, { label: "ctx: border-radius 30px on the wrapper", width: 300, sizeStyle: (t, w) => `width:${w}px;aspect-ratio:${t.w}/${t.h};border-radius:30px;overflow:hidden` });
	await cond(b0, { label: "ctx: transform rotate(0.5deg) scale(.9) ancestor", width: 300, wrap: anc("transform:rotate(0.5deg) scale(.9);width:300px") });
	await cond(b0, { label: "ctx: dir=rtl ancestor", width: 300, wrap: (x) => `<div dir=rtl style="width:300px">${x}</div>` });
	await cond(b0, { label: "ctx: dir=rtl on the wrapper itself", width: 300, extraCss: ".t,.c{direction:rtl}" });
	for (const wm of ["vertical-rl", "vertical-lr", "sideways-rl"]) {
		await cond(b0, { label: `ctx: writing-mode ${wm} ancestor, explicit width`, width: 300, wrap: anc(`writing-mode:${wm}`) });
		await cond(b0, { label: `ctx: writing-mode ${wm} ancestor, height only`, width: 300, wrap: anc(`writing-mode:${wm}`), sizeStyle: (t) => `height:${Math.round((300 * t.h) / t.w)}px;aspect-ratio:${t.w}/${t.h}` });
	}
}
if (want("text")) {
	const H = { "letter-spacing:5px": "", "letter-spacing:-2px": "", "word-spacing:20px": "", "text-transform:uppercase": "", "text-transform:lowercase": "", "line-height:3": "", "line-height:0": "", 'font-feature-settings:"smcp","liga" 0,"calt" 0': "", "font-variant:small-caps": "", "font-variant-ligatures:none": "", "hyphens:auto": "", "text-wrap:balance": "", "text-wrap:nowrap": "", "white-space:nowrap": "", "white-space:normal": "", "white-space:pre": "", "text-shadow:3px 3px 0 red": "", "color:rgba(255,0,0,.3)": "", "color:transparent": "", "font-synthesis:none": "", "-webkit-text-stroke:2px red": "", "-webkit-text-fill-color:transparent": "", "text-align:right": "", "text-align:justify;text-align-last:justify": "", "text-indent:40px": "", "font-size:4px": "", "font-size:90px": "", "font-style:italic;font-weight:900;font-stretch:50%": "", "font-kerning:none": "", "text-rendering:geometricPrecision": "", "text-rendering:optimizeSpeed": "", "-webkit-font-smoothing:none": "", "word-break:keep-all;overflow-wrap:normal;line-break:strict": "", "text-decoration:underline wavy red 4px": "", "text-emphasis:filled red": "", "font-palette:dark": "", "font-variant-emoji:text": "", "-webkit-text-security:disc": "", "text-size-adjust:200%": "", "font-size-adjust:1": "", "tab-size:1;unicode-bidi:bidi-override;direction:rtl": "", "text-orientation:upright;text-combine-upright:all": "", "color-scheme:dark": "", "user-select:all": "", "visibility:visible;font-family:monospace;font-variation-settings:'wght' 900": "", "letter-spacing:.12em;word-spacing:.16em;line-height:1.5": " (WCAG 1.4.12 values, inherited)" };
	for (const [style, note] of Object.entries(H)) await cond(b0, { label: `inherit: ${style}${note}`.slice(0, 58), width: 240, wrap: anc(style) });
	await cond(b0, { label: "inherit: all of the above at once", width: 240, wrap: anc(Object.keys(H).filter((k) => !k.startsWith("color:transparent") && !k.includes("text-fill")).join(";")) });
	// ancestor effects: compared with the control under the same ancestor
	for (const style of ["opacity:.5", "filter:grayscale(1)", "filter:blur(2px)", "filter:hue-rotate(90deg) contrast(1.5)", "mix-blend-mode:multiply;background:#ccc", "backdrop-filter:blur(2px)", "contain:paint;content-visibility:auto", "will-change:transform", "clip-path:inset(4px round 10px)", "mask-image:linear-gradient(#000,transparent)", "zoom:1.7", "zoom:.33"]) await cond(b0, { label: `ancestor: ${style}`, width: 240, wrap: anc(style) });
	// author rules that reach the pseudo-element
	const A = { "*{font-family:Arial!important}": "", "*,*::before,*::after{font-family:Arial!important}": "", "*{letter-spacing:.12em!important;word-spacing:.16em!important;line-height:1.5!important}": "", "*,::before,::after{letter-spacing:.12em!important;word-spacing:.16em!important;line-height:1.5!important}": "", "*,::before,::after{box-sizing:border-box;border:0 solid;margin:0;padding:0}": " (reset)", "*,::before,::after{font-size:16px!important}": "", "*,::before,::after{color:#000!important;background:#fff!important}": " (high-contrast extension style)", "*,::before,::after{filter:none!important}": "", "*,::before,::after{transition:all .3s!important;animation-duration:0s!important}": "", "::before,::after{content:none!important}": "", "*,::before,::after{text-shadow:0 0 1px #000!important}": "", "*,::before,::after{max-width:100%}": " (common reset)", "*,::before,::after{position:relative}": "", "*,::before,::after{transform:none!important;scale:none!important}": " (reduced-motion style)", "*{min-width:0;min-height:0}": "" };
	for (const [rule, note] of Object.entries(A)) await cond(b0, { label: `author: ${rule}${note}`.slice(0, 58), width: 240, extraCss: rule });
	await cond(b0, { label: "media: forced-colors active", width: 240, media: { forcedColors: "active" } });
	await cond(b0, { label: "media: prefers-color-scheme dark + color-scheme", width: 240, media: { colorScheme: "dark" }, extraCss: ":root{color-scheme:light dark}" });
	await cond(b0, { label: "media: print", width: 240, media: { media: "print" } });
	await cond(b0, { label: "media: prefers-contrast more + reduced-transparency", width: 240, media: { contrast: "more", reducedMotion: "reduce" } });
}
await b0.close();
if (want("flags")) {
	const F = [["minimum font size 24 (Chrome UI maximum)", ["--blink-settings=minimumFontSize=24,minimumLogicalFontSize=24"], {}], ["minimum font size 36 (beyond the UI range)", ["--blink-settings=minimumFontSize=36,minimumLogicalFontSize=36"], {}], ["default font size 40 / fixed 40", ["--blink-settings=defaultFontSize=40,defaultFixedFontSize=40"], {}], ["--force-device-scale-factor=1.25", ["--force-device-scale-factor=1.25"], { deviceScaleFactor: undefined }], ["--force-device-scale-factor=1.1", ["--force-device-scale-factor=1.1"], { deviceScaleFactor: undefined }], ["--force-device-scale-factor=0.75", ["--force-device-scale-factor=0.75"], { deviceScaleFactor: undefined }], ["text autosizing + accessibilityFontScaleFactor=2 (mobile)", ["--blink-settings=textAutosizingEnabled=true,accessibilityFontScaleFactor=2.0"], { isMobile: true, hasTouch: true, viewport: { width: 400, height: 800 } }], ["forced dark mode (blink forceDarkModeEnabled)", ["--blink-settings=forceDarkModeEnabled=true"], {}], ["--force-dark-mode --enable-features=WebContentsForceDark", ["--force-dark-mode", "--enable-features=WebContentsForceDark"], {}], ["--font-render-hinting=none --disable-lcd-text", ["--font-render-hinting=none", "--disable-lcd-text"], {}], ["--disable-font-subpixel-positioning", ["--disable-font-subpixel-positioning"], {}], ["GPU raster off (--disable-gpu)", ["--disable-gpu"], {}], ["--force-color-profile=display-p3-d65", ["--force-color-profile=display-p3-d65"], {}]];
	for (const [label, args, ctx] of F) {
		const b = await chromium.launch({ args });
		const c = { ...ctx }; if ("deviceScaleFactor" in c && c.deviceScaleFactor === undefined) { delete c.deviceScaleFactor; c.deviceScaleFactor = null; }
		try { await cond(b, { label: `flag: ${label}`.slice(0, 58), width: 240, ctx: c.deviceScaleFactor === null ? { viewport: null, deviceScaleFactor: undefined } : c }); } catch (e) { console.log(`flag: ${label} FAILED ${String(e).slice(0, 200)}`); }
		await b.close();
	}
}
writeFileSync(`${OUT}/c3/results-${groups.join("-") || "all"}.json`, JSON.stringify(results, null, 1));
