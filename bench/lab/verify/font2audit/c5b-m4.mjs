// Check 5b: is mitigation M4 (glyphs drawn 720 px below their origin, text box moved up by the same amount) a faithful decoder?
import { readFileSync } from "node:fs";
import { loadCorpus, loadMethod, renderInBrowser, score, serializePayload, cssSizes } from "../../../lib/harness.mjs";
import { chromium, items, esc, raw, diff, OUT, sharp } from "./lib.mjs";
import { ALPHABET, buildFont, toWoff2 } from "../../font2/font.mjs";
const bookFile = JSON.parse(readFileSync(new URL("../../font2/books/3x2-s0.85-mix0.02-K90-P64-cw3.json", import.meta.url), "utf8"));
function shiftedFont(dyUnits) {
	const UPM = 1200, bw = 3, bh = 2, bleed = 30, cell = UPM / bh, adv = cell * bw;
	const glyphs = [{ advance: adv }];
	for (let b = 0; b < bh; b++) for (let a = 0; a < bw; a++) glyphs.push({ advance: adv, rects: [[a * cell, UPM - (b + 1) * cell - bleed - dyUnits, (a + 1) * cell + bleed, UPM - b * cell - dyUnits]] });
	const byChar = new Map(bookFile.book.map((e, i) => [ALPHABET[i], e]));
	for (let i = 0; i < 94; i++) { const ch = String.fromCharCode(0x21 + i); const e = byChar.get(ch); glyphs.push(e ? { char: ch, advance: adv, layers: e.map((c, sub) => ({ glyph: 1 + sub, colour: c })) } : { char: ch, advance: adv }); }
	return toWoff2(buildFont({ glyphs, palette: bookFile.palette.map((c) => [...c, 255]), unitsPerEm: UPM, opts: {} }));
}
const shipped = (await loadMethod("lab-font2-n24")).css;
const fontB64 = shipped.match(/base64,([A-Za-z0-9+/=]+)/)[1];
const M4 = shipped.replace(fontB64, shiftedFont(27000).toString("base64")).replace("left:0;top:0;", "left:0;top:calc(100cqw*-15/var(--w));");
console.log("M4 stylesheet", JSON.stringify(cssSizes(M4)), "shipped", JSON.stringify(cssSizes(shipped)));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
for (const [id, corpus] of [["lab-font2-n24", "corpus"], ["lab-font2-n96", "corpus"], ["lab-font2-n24", "holdout"]]) {
	const m = await loadMethod(id); const images = await loadCorpus(undefined, corpus);
	const payloads = []; for (const im of images) payloads.push(serializePayload(await m.encode(im.path, {})));
	for (const [label, css] of [["shipped", m.css], ["M4", M4]]) {
		const { renders, errors } = await renderInBrowser({ element: "div", css }, images, payloads);
		const s = []; for (let i = 0; i < images.length; i++) s.push(await score(images[i], renders[i]));
		console.log(`${id} ${corpus} ${label.padEnd(8)} dE ${mean(s.map((x) => x.dE)).toFixed(3)} ssim ${mean(s.map((x) => x.ssim)).toFixed(4)} psnr ${mean(s.map((x) => x.psnr)).toFixed(3)} dEBlur ${mean(s.map((x) => x.dEBlur)).toFixed(3)} errors ${errors.length}`);
	}
}
// sizes, dpr, scrolled positions, many rows; blocked font at the top tier
const n24 = await items("lab-font2-n24", "corpus"), n96 = await items("lab-font2-n96", "corpus"), n240 = await items("lab-font2-n240", "corpus");
const T = [n24.items.find((i) => i.name === "kodim03"), n24.items.find((i) => i.name === "kodim04"), n96.items.find((i) => i.name === "p-portrait-1"), n240.items.find((i) => i.name === "p-portrait-1"), n240.items.find((i) => i.name === "p-wide-2")];
console.log("rows per test item:", T.map((t) => `${t.attr}:${Math.ceil(t.text.length / (t.attr.charCodeAt(0) - 96))} rows`).join(" "));
const b = await chromium.launch();
async function page(css, { width, dpr = 1, scroll = 0, csp, pre = 0 }) {
	const p = await b.newPage({ viewport: { width: 1300, height: 700 }, deviceScaleFactor: dpr });
	const html = `<!doctype html><html><head><meta charset=utf-8><style>html,body{margin:0;background:#fff}${css}</style></head><body><div style="height:${pre}px"></div>${T.map((t) => `<div class=t ${t.attr}="${esc(t.text)}" style="width:${width}px;aspect-ratio:${t.w}/${t.h};margin:0 6px 6px 0;float:left"></div>`).join("")}<div style="clear:both;height:3000px"></div></body></html>`;
	await p.route("http://localhost/p", (r) => r.fulfill({ contentType: "text/html", headers: csp ? { "content-security-policy": csp } : {}, body: html }));
	await p.goto("http://localhost/p"); await p.evaluate(() => document.fonts.ready);
	if (scroll) await p.evaluate((y) => scrollTo(0, y), scroll);
	await p.waitForTimeout(200);
	const s = await p.screenshot(); await p.close(); return s;
}
for (const o of [{ width: 80 }, { width: 240 }, { width: 240, dpr: 2 }, { width: 240, dpr: 1.5 }, { width: 240, scroll: 77 }, { width: 240, pre: 2000, scroll: 1950 }, { width: 240, pre: 2000, scroll: 2100 }, { width: 640, scroll: 300 }, { width: 1200, scroll: 500 }]) {
	const a = await page(shipped, o), c = await page(M4, o);
	console.log(`M4 vs shipped ${JSON.stringify(o).padEnd(44)} ${JSON.stringify(diff(await raw(a), await raw(c)))}`);
}
const CSPF = "default-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'";
for (const o of [{ width: 240 }, { width: 80 }, { width: 640 }]) {
	const s = await page(M4, { ...o, csp: CSPF }); const r = await raw(s); let nw = 0; for (let i = 0; i < r.data.length; i += 3) if (765 - r.data[i] - r.data[i + 1] - r.data[i + 2] > 12) nw++;
	const s0 = await page(shipped, { ...o, csp: CSPF }); const r0 = await raw(s0); let nw0 = 0; for (let i = 0; i < r0.data.length; i += 3) if (765 - r0.data[i] - r0.data[i + 1] - r0.data[i + 2] > 12) nw0++;
	console.log(`font blocked, width ${o.width}: non-white pixels M4 ${nw} (shipped ${nw0}) of ${r.w * r.h}`);
}
// the data: SVG filter blocked by CSP while the font is allowed
{
	const s = await page(shipped, { width: 240, csp: "default-src 'self'; style-src 'unsafe-inline'; font-src data:" }), ok = await page(shipped, { width: 240 });
	await sharp(s).extract({ left: 0, top: 0, width: 1300, height: 380 }).resize({ width: 900 }).toFile(`${OUT}/c5/svg-filter-blocked.png`);
	console.log("SVG filter blocked (font allowed) vs normal:", JSON.stringify(diff(await raw(s), await raw(ok))));
}
await b.close();
// forced dark flags: did they do anything? (page background pixel)
for (const args of [["--blink-settings=forceDarkModeEnabled=true"], ["--force-dark-mode", "--enable-features=WebContentsForceDark"], []]) {
	const bb = await chromium.launch({ args }); const p = await bb.newPage({ viewport: { width: 300, height: 200 } });
	await p.setContent(`<style>${shipped}</style><p>text</p><div e="${esc(T[0].text)}" style="width:120px;aspect-ratio:3/2"></div>`); await p.evaluate(() => document.fonts.ready);
	const r = await raw(await p.screenshot()); console.log(`flags ${JSON.stringify(args)}: background pixel ${[...r.data.subarray(0, 3)]}`); await bb.close();
}
