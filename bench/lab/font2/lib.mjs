// font2 lab helpers: one Chromium, many pages; fonts from codebooks.
import { createRequire } from "node:module";
import { ALPHABET, buildFont, toWoff2 } from "./font.mjs";
const require = createRequire(import.meta.url);
export const { chromium } = require("playwright");
export const sharp = (await import("sharp")).default;

let browser;
export async function getBrowser(args = []) { browser ??= await chromium.launch({ args }); return browser; }
export async function closeBrowser() { if (browser) await browser.close(); browser = undefined; }
export async function withPage(html, fn, { width = 800, height = 600, dpr = 1 } = {}) {
	const b = await getBrowser();
	const page = await b.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
	const errors = [];
	page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.text()); });
	await page.setContent(html);
	await page.evaluate(() => document.fonts.ready);
	const out = await fn(page, errors);
	await page.close();
	return out;
}

export const UPM = 1200;
/**
 * COLRv0 font for a block codebook. book: [k][bw*bh] entries, each either [r,g,b] (8 bit) or a palette index when
 * `palette` is given. Em = block height, advance = bw/bh em. Cells bleed right/down by `bleed` units so later glyphs
 * (painted later) cover hairline seams. chars: the characters for entries 0..k-1.
 */
export function fontForBook(book, bw, bh, { bleed = 30, palette: pal, chars = ALPHABET, opts = {}, contiguous = true } = {}) {
	const cell = UPM / bh;
	const adv = cell * bw;
	const glyphs = [{ advance: adv }];
	for (let b = 0; b < bh; b++) for (let a = 0; a < bw; a++) glyphs.push({ advance: adv, rects: [[a * cell, UPM - (b + 1) * cell - bleed, (a + 1) * cell + bleed, UPM - b * cell]] });
	const palette = pal ? pal.map((c) => [...c, 255]) : [];
	const key = new Map();
	const colourIndex = (c) => { if (pal) return c; const k = c.join(","); if (!key.has(k)) { key.set(k, palette.length); palette.push([...c, 255]); } return key.get(k); };
	const byChar = new Map(book.map((entry, i) => [chars[i], entry]));
	const list = contiguous ? Array.from({ length: 94 }, (_, i) => String.fromCharCode(0x21 + i)) : chars.slice(0, book.length);
	for (const ch of list) {
		const entry = byChar.get(ch);
		glyphs.push(entry ? { char: ch, advance: adv, layers: entry.map((c, sub) => ({ glyph: 1 + sub, colour: colourIndex(c) })) } : { char: ch, advance: adv });
	}
	return buildFont({ glyphs, palette, unitsPerEm: UPM, opts });
}
export const b64 = (buf) => buf.toString("base64");
export const fontUrl = (ttf, woff2 = true) => (woff2 ? `data:font/woff2;base64,${b64(toWoff2(ttf))}` : `data:font/ttf;base64,${b64(ttf)}`);
export { ALPHABET, buildFont, toWoff2 };
