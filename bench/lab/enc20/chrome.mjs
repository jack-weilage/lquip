// Chromium helpers shared by the probes in this lab: render many payloads on one page and read pixels.
import { createRequire } from "node:module";
import sharp from "sharp";
const require = createRequire(import.meta.url);
export const { chromium } = require("playwright");
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

/** items: array of attribute strings (may contain style="..."); returns raw RGB + tile geometry. */
export async function shoot(browser, css, items, { w = 120, h = 80, cols = 32, tag = "img" } = {}) {
	const rows = Math.ceil(items.length / cols);
	const page = await browser.newPage({ viewport: { width: cols * w, height: rows * h }, deviceScaleFactor: 1 });
	const errors = [];
	page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
	const cells = items.map((attrs, i) => {
		const pos = `position:absolute;left:${(i % cols) * w}px;top:${Math.floor(i / cols) * h}px;width:${w}px;height:${h}px`;
		const merged = attrs.includes('style="') ? attrs.replace('style="', `style="`).replace(/style="([^"]*)"/, (_, s) => `style="${s};${pos}"`) : `${attrs} style="${pos}"`;
		return tag === "img" ? `<img ${merged} src="${BLANK}">` : `<${tag} ${merged}></${tag}>`;
	});
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${css}</style>${cells.join("")}`);
	const png = await page.screenshot({ type: "png" });
	await page.close();
	const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	return { data, width: info.width, w, h, cols, errors };
}
export function tile(shot, index) {
	const { data, width, w, h, cols } = shot;
	const out = new Uint8Array(w * h * 3);
	const left = (index % cols) * w;
	const top = Math.floor(index / cols) * h;
	for (let y = 0; y < h; y++) out.set(data.subarray(((top + y) * width + left) * 3, ((top + y) * width + left + w) * 3), y * w * 3);
	return out;
}
export function diff(a, b) {
	let px = 0;
	let max = 0;
	for (let i = 0; i < a.data.length; i += 3) {
		const m = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
		if (m) {
			px++;
			if (m > max) max = m;
		}
	}
	return { px, total: a.data.length / 3, max };
}
export function lcg(seed = 1) {
	let s = seed >>> 0;
	return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}
/** n payloads (unsigned 0..2^20-1); the first 256 sweep every base colour with random cells. */
export function samplePayloads(n, seed = 1) {
	const rnd = lcg(seed);
	const out = [];
	for (let i = 0; i < n; i++) out.push(i < 256 ? (Math.floor(rnd() * 4096) << 8) | i : Math.floor(rnd() * 2 ** 20));
	return out;
}
