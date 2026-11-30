// Check 5: what is shown when the data: font is blocked, and can CSS make that failure invisible?
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium, items, esc, OUT, sharp, raw, diff } from "./lib.mjs";
import { ALPHABET, buildFont, toWoff2 } from "../../font2/font.mjs"; // read-only use of the track's font writer
mkdirSync(`${OUT}/c5`, { recursive: true });
const n24 = await items("lab-font2-n24", "corpus"), n96 = await items("lab-font2-n96", "corpus");
const T = [...["kodim03", "kodim04", "p-wide-2", "kodim23"].map((n) => n24.items.find((i) => i.name === n)), ...["kodim03", "p-portrait-1"].map((n) => n96.items.find((i) => i.name === n))];
const CSS = n24.css;
const fontB64 = CSS.match(/base64,([A-Za-z0-9+/=]+)/)[1];
const body = T.map((t) => `<div class=t ${t.attr}="${esc(t.text)}" style="width:240px;aspect-ratio:${t.w}/${t.h};margin:6px;float:left"></div>`).join("");
const doc = (css) => `<!doctype html><html><head><meta charset=utf-8><style>html,body{margin:0;background:#fff}${css}</style></head><body>${body}</body></html>`;
async function shot(css, { csp, args = [], label } = {}) {
	const b = await chromium.launch({ args });
	const page = await b.newPage({ viewport: { width: 780, height: 560 } });
	const errs = []; page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 140)); });
	await page.route("http://localhost/p", (r) => r.fulfill({ contentType: "text/html", headers: csp ? { "content-security-policy": csp } : {}, body: doc(css) }));
	await page.goto("http://localhost/p"); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
	const s = await page.screenshot();
	const status = await page.evaluate(() => [...document.fonts].map((f) => f.status).join());
	await b.close();
	if (label) writeFileSync(`${OUT}/c5/${label}.png`, s);
	return { s, status, errs };
}
const white = async (png) => { const r = await raw(png); let nw = 0, sum = 0; for (let i = 0; i < r.data.length; i += 3) { const d = 765 - r.data[i] - r.data[i + 1] - r.data[i + 2]; sum += d / 3; if (d > 12) nw++; } return { nonWhitePct: +(100 * nw / (r.w * r.h)).toFixed(2), meanInk: +(sum / (r.w * r.h)).toFixed(2) }; };
const ok = await shot(CSS, { label: "0-normal" });
const okInk = await white(ok.s);
console.log(`normal: fonts ${ok.status}, non-white ${okInk.nonWhitePct}% of the page`);
const CSP_FONT = "default-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'";
console.log("\n-- failure modes with the shipped stylesheet (error = mean |diff| against the normal render; ink = non-white share of the page)");
const fail = {};
for (const [label, opt, css] of [
	["CSP font-src 'self' (no data:)", { csp: CSP_FONT }, CSS],
	["CSP default-src 'self'; style-src 'unsafe-inline' (blocks font and data: SVG)", { csp: "default-src 'self'; style-src 'unsafe-inline'" }, CSS],
	["CSP allows font data: but not img/default data: (SVG filter)", { csp: "default-src 'self'; style-src 'unsafe-inline'; font-src data:" }, CSS],
	["--disable-remote-fonts", { args: ["--disable-remote-fonts"] }, CSS],
	["corrupt font (one byte flipped mid-file)", {}, CSS.replace(fontB64, (() => { const b = Buffer.from(fontB64, "base64"); b[700] ^= 0xff; return b.toString("base64"); })())],
	["truncated font (last 200 bytes missing)", {}, CSS.replace(fontB64, Buffer.from(fontB64, "base64").subarray(0, 1108).toString("base64"))],
]) {
	const r = await shot(css, { ...opt, label: `1-${label.replace(/[^a-z0-9]+/gi, "-").slice(0, 40)}` });
	fail[label] = r;
	console.log(`${label.padEnd(78)} fonts ${r.status.padEnd(7)} error ${JSON.stringify(diff(await raw(r.s), await raw(ok.s)))} ink ${JSON.stringify(await white(r.s))} ${r.errs[0] ?? ""}`);
}
// ---- mitigations ----
// M4 font: same book and palette, but every colour rectangle is drawn DY font units below its normal place.
const bookFile = JSON.parse(readFileSync(new URL("../../font2/books/3x2-s0.85-mix0.02-K90-P64-cw3.json", import.meta.url), "utf8"));
function shiftedFont(dyUnits, dxUnits = 0) {
	const UPM = 1200, bw = 3, bh = 2, bleed = 30, cell = UPM / bh, adv = cell * bw;
	const glyphs = [{ advance: adv }];
	for (let b = 0; b < bh; b++) for (let a = 0; a < bw; a++) glyphs.push({ advance: adv, rects: [[a * cell + dxUnits, UPM - (b + 1) * cell - bleed - dyUnits, (a + 1) * cell + bleed + dxUnits, UPM - b * cell - dyUnits]] });
	const byChar = new Map(bookFile.book.map((e, i) => [ALPHABET[i], e]));
	for (let i = 0; i < 94; i++) { const ch = String.fromCharCode(0x21 + i); const e = byChar.get(ch); glyphs.push(e ? { char: ch, advance: adv, layers: e.map((c, sub) => ({ glyph: 1 + sub, colour: c })) } : { char: ch, advance: adv }); }
	return toWoff2(buildFont({ glyphs, palette: bookFile.palette.map((c) => [...c, 255]), unitsPerEm: UPM, opts: {} }));
}
const rebuilt = shiftedFont(0);
console.log(`\nrebuilt font with shift 0: ${rebuilt.length} B, identical to the shipped font: ${rebuilt.toString("base64") === fontB64}`);
const DY = 27000; // 720 px at the 32 px layout size (int16 limit is 32767 units)
const f4 = shiftedFont(DY);
const M = {
	"M0 shipped": CSS,
	"M1 color:transparent on ::before": CSS.replace("direction:ltr;", "direction:ltr;color:transparent;"),
	"M1b color:#0000 via -webkit-text-fill-color": CSS.replace("direction:ltr;", "direction:ltr;-webkit-text-fill-color:transparent;"),
	"M2 color:#999 (failure becomes a grey patch)": CSS.replace("direction:ltr;", "direction:ltr;color:#999;"),
	"M3 size-adjust:3200% + font-size 1px": CSS.replace("src:url(", "size-adjust:3200%;src:url(").replace("font:32px/1 q", "font:1px/32px q"),
	"M3b size-adjust:32000% + font-size .1px": CSS.replace("src:url(", "size-adjust:32000%;src:url(").replace("font:32px/1 q", "font:.1px/32px q"),
	"M4 glyphs drawn 720px below origin, box moved up": CSS.replace(fontB64, f4.toString("base64")).replace("left:0;top:0;", "left:0;top:calc(100cqw*-15/var(--w));"),
	"M5 opacity:0 text + visible COLR? (font-palette)": CSS.replace("direction:ltr;", "direction:ltr;color:rgb(0 0 0/.004);"),
};
console.log(`M4 font ${f4.length} B (shipped ${Buffer.from(fontB64, "base64").length} B)`);
console.log("\n-- mitigations: 'normal' must match the shipped render (error ~0); 'blocked' (CSP font-src 'self') should leave no ink");
const res = [];
for (const [label, css] of Object.entries(M)) {
	const key = label.split(" ")[0];
	const a = await shot(css, { label: `2-${key}-normal` });
	const b = await shot(css, { csp: CSP_FONT, label: `2-${key}-blocked` });
	const c = await shot(css, { args: ["--blink-settings=minimumFontSize=24,minimumLogicalFontSize=24"] });
	const d = await shot(css + "*,*::before,*::after{font-family:Arial!important}", {});
	const row = { label, normalErr: diff(await raw(a.s), await raw(ok.s)), blockedInk: await white(b.s), minFont24Err: diff(await raw(c.s), await raw(ok.s)), forcedFontInk: await white(d.s), status: a.status };
	res.push(row);
	console.log(`${label.padEnd(50)} normal: error ${row.normalErr.mean} (max ${row.normalErr.max}) | blocked: ink ${row.blockedInk.nonWhitePct}% | min-font-size 24: error ${row.minFont24Err.mean} | forced Arial !important on ::before: ink ${row.forcedFontInk.nonWhitePct}% (normal page has ${okInk.nonWhitePct}%)`);
}
writeFileSync(`${OUT}/c5/results.json`, JSON.stringify(res, null, 1));
// montage: normal | CSP blocked (shipped) | M2 blocked | M4 blocked | M4 normal
const tiles = ["0-normal", "1-CSP-font-src-self-no-data-", "2-M2-blocked", "2-M3-blocked", "2-M4-blocked", "2-M4-normal"];
const bufs = await Promise.all(tiles.map((f) => sharp(`${OUT}/c5/${f}.png`).resize({ width: 390 }).png().toBuffer({ resolveWithObject: true })));
await sharp({ create: { width: 3 * 396, height: 2 * (bufs[0].info.height + 6), channels: 3, background: "#f0f" } }).composite(bufs.map((b, i) => ({ input: b.data, left: (i % 3) * 396, top: Math.floor(i / 3) * (bufs[0].info.height + 6) }))).png().toFile(`${OUT}/c5/montage.png`);
