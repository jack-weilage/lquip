// Probe helper: render HTML in Chromium, return raw RGBA pixels of a clip rect.
import { createRequire } from "node:module";
import sharp from "sharp";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
let browser;
export async function shot(html, { width = 800, height = 600, clip, save, evaluate } = {}) {
	browser ??= await chromium.launch();
	const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
	const errors = [];
	page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.text()); });
	await page.setContent(`<!doctype html><meta charset=utf-8><style>html,body{margin:0;background:#fff}</style>${html}`);
	await page.waitForTimeout(150);
	const evald = evaluate ? await page.evaluate(evaluate) : undefined;
	const png = await page.screenshot({ type: "png", clip });
	await page.close();
	if (save) await sharp(png).toFile(save);
	const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	const px = (x, y) => { const i = (y * info.width + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };
	return { data, w: info.width, h: info.height, px, errors, evald, png };
}
export async function done() { if (browser) await browser.close(); browser = undefined; }
/** 1x1 opaque red PNG / 4x4 etc. helpers */
export async function solidPng(r, g, b, w = 4, h = 4, alpha = 255) {
	const buf = await sharp({ create: { width: w, height: h, channels: 4, background: { r, g, b, alpha: alpha / 255 } } }).png().toBuffer();
	return `data:image/png;base64,${buf.toString("base64")}`;
}
export const BLANK_GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
