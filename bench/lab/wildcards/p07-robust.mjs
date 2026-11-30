// Probe 07: layout robustness of the font carrier: the same payload at odd container widths and device pixel ratios
// must give the same picture (wrapping exactly Ws glyphs per row, no seams). Reports mean abs diff (0..255) between
// each render, downscaled to 48x32, and the 384px DPR1 reference.
import { createRequire } from "node:module";
import sharp from "sharp";
import { make } from "./fontvq.mjs";
import { CORPUS } from "./sandbox.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const m = make({ N: 24, bw: 3, bh: 2, sigma: 0.5 });
const [[name, text]] = Object.entries((await m.encode(`${CORPUS}/kodim23.jpg`)).attrs);
const browser = await chromium.launch();
const shots = [];
for (const [width, dpr] of [[384, 1], [97, 1], [333.3, 1], [777, 1], [384, 2], [250.5, 1.5]]) {
	const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: dpr });
	await page.setContent(`<style>html,body{margin:0}${m.css}</style><div ${name}="${text}" style="position:absolute;left:3.3px;top:2.7px;width:${width}px;aspect-ratio:3/2"></div>`);
	await page.evaluate(() => document.fonts.ready);
	const png = await page.screenshot({ type: "png", clip: { x: 4, y: 3, width: Math.floor(width) - 1, height: Math.floor(width / 1.5) - 1 } });
	shots.push({ width, dpr, raw: await sharp(png).removeAlpha().resize(48, 32, { fit: "fill" }).raw().toBuffer() });
	await page.close();
}
await browser.close();
for (const s of shots) { let d = 0; for (let i = 0; i < s.raw.length; i++) d += Math.abs(s.raw[i] - shots[0].raw[i]); console.log(`width ${s.width}px dpr ${s.dpr}: mean abs diff vs reference ${(d / s.raw.length).toFixed(2)}`); }
