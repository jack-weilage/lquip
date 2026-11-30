// The cells renderer puts a filter on the <img> itself. Does the loaded image come through untouched?
//   bun bench/lab/verify/tchigh-report/loaded.mjs
// Renders an opaque test image (random blocks + fine detail) and a half-transparent PNG inside <img l=…> with the
// decoder stylesheet, and compares with the same <img> without the l attribute.
import { createRequire } from "node:module";
import sharp from "sharp";
import { configs } from "../../tchigh/configs.mjs";
import { build } from "../../tchigh/gen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const W = 192, H = 128;
let seed = 5;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const raw = Buffer.alloc(W * H * 4);
for (let i = 0; i < W * H; i++) { raw[4 * i] = rnd() * 256; raw[4 * i + 1] = ((i % W) * 255) / W; raw[4 * i + 2] = rnd() * 256; raw[4 * i + 3] = 255; }
const opaque = `data:image/png;base64,${(await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer()).toString("base64")}`;
for (let i = 0; i < W * H; i++) raw[4 * i + 3] = (i % W) < W / 3 ? 255 : (i % W) < (2 * W) / 3 ? 128 : 0;
const partial = `data:image/png;base64,${(await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer()).toString("base64")}`;
const browser = await chromium.launch();
for (const name of ["s149-n12x8", "pcm170-n10x7-q4", "s149-n12x8-blobs"]) {
	const codec = await build(configs[name]);
	const l = codec.wrap(codec.fields.map((f) => f.m >> 1)).attrs.l;
	const page = await browser.newPage({ viewport: { width: 4 * (W + 8), height: H + 8 }, deviceScaleFactor: 1 });
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}img{position:absolute;top:0;width:${W}px;height:${H}px}</style><style>${codec.css}</style><img src="${opaque}" style="left:0"><img l="${l}" src="${opaque}" style="left:${W + 8}px"><img src="${partial}" style="left:${2 * (W + 8)}px"><img l="${l}" src="${partial}" style="left:${3 * (W + 8)}px">`);
	await page.waitForTimeout(200);
	const shot = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	const diff = (a, b, x0, x1) => { let max = 0, sum = 0, n = 0; for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) { const d = Math.abs(shot.data[(y * shot.info.width + a * (W + 8) + x) * 3 + c] - shot.data[(y * shot.info.width + b * (W + 8) + x) * 3 + c]); sum += d; n++; if (d > max) max = d; } return `mean ${(sum / n).toFixed(2)} max ${max}`; };
	console.log(`${name.padEnd(18)} opaque image, with vs without l: ${diff(0, 1, 0, W)} | PNG alpha 1 third: ${diff(2, 3, 2, W / 3 - 2)} | alpha 0.5 third: ${diff(2, 3, W / 3 + 2, (2 * W) / 3 - 2)} | alpha 0 third (placeholder shows): ${diff(2, 3, (2 * W) / 3 + 2, W)}`);
}
await browser.close();
