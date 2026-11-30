// Behaviour probes for a background-based placeholder on a bare <img> (Chromium):
//   1. transparent PNG: does the placeholder stay visible behind transparent pixels after the image has loaded?
//   2. loading="lazy": is the placeholder painted while the image is still pending (in view, request hanging)?
//   3. broken image with alt text: what is drawn over the placeholder?
//   4. width/height attributes missing: does the cover-aware decoder fall back to the plain behaviour?
//   bun bench/lab/critic/probe-behaviour.mjs
import { createRequire } from "node:module";
import sharp from "sharp";
import { buildProg } from "./prog.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const P = await buildProg("p16", { cover: true });
const payload = "6113554078730123";
const W = 192, H = 128;
// 64x64 PNG: left half fully transparent, right half opaque red
const raw = Buffer.alloc(64 * 64 * 4);
for (let y = 0; y < 64; y++) for (let x = 32; x < 64; x++) raw.set([255, 0, 0, 255], (y * 64 + x) * 4);
const png = `data:image/png;base64,${(await sharp(raw, { raw: { width: 64, height: 64, channels: 4 } }).png().toBuffer()).toString("base64")}`;
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 400 }, deviceScaleFactor: 1 });
await page.route("**/hang.jpg", () => {}); // never answered: the image stays pending
await page.route("**/missing.jpg", (r) => r.fulfill({ status: 404, body: "" }));
const st = (i) => `position:absolute;left:${i * 200}px;top:0;width:${W}px;height:${H}px`;
await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${P.css}</style>
<img l="${payload}" width="3" height="2" src="${GIF}" style="${st(0)}">
<img l="${payload}" width="3" height="2" src="${png}" style="${st(1)}">
<img l="${payload}" width="3" height="2" src="http://probe.invalid/hang.jpg" loading="lazy" alt="" style="${st(2)}">
<img l="${payload}" width="3" height="2" src="http://probe.invalid/missing.jpg" alt="A description of the picture" style="${st(3)}">
<img l="${payload}" src="${GIF}" style="${st(4)}">`, { waitUntil: "commit" });
await page.waitForTimeout(1500);
const shot = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const region = (i, x0, x1) => { const out = []; for (let y = 4; y < H - 4; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) out.push(shot.data[(y * shot.info.width + i * 200 + x) * 3 + c]); return out; };
const diff = (a, b) => { let m = 0, s = 0; for (let k = 0; k < a.length; k++) { const d = Math.abs(a[k] - b[k]); s += d; if (d > m) m = d; } return `mean ${(s / a.length).toFixed(2)}, max ${m}`; };
console.log("1. transparent PNG, transparent half vs placeholder alone:", diff(region(1, 4, W / 2 - 4), region(0, 4, W / 2 - 4)), "-> the placeholder stays visible behind transparent pixels");
console.log("   opaque half is the image (red):", region(1, W / 2 + 8, W / 2 + 9).slice(0, 3).join(","));
console.log("2. lazy + pending request vs placeholder alone:", diff(region(2, 4, W - 4), region(0, 4, W - 4)));
console.log("3. broken image with alt text vs placeholder alone:", diff(region(3, 4, W - 4), region(0, 4, W - 4)), "(alt text / broken-image icon drawn over the placeholder)");
console.log("4. no width/height attributes vs with (same box, no --box):", diff(region(4, 4, W - 4), region(0, 4, W - 4)));
console.log("   complete flags:", JSON.stringify(await page.evaluate(() => [...document.images].map((i) => [i.complete, i.naturalWidth]))));
await browser.close();
