// Probe 5: pixel values at the right edge of a 128x192 element for the 12x8 cells decoder (model vs Chromium),
// with and without the filter, to see what the last pixel column is made of.
import { createRequire } from "node:module";
import sharp from "sharp";
import { build } from "../gen.mjs";
import { configs } from "../configs.mjs";
import { parseOver } from "../eval.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const over = parseOver(process.argv.slice(2));
const W = over.W ?? 128, H = over.H ?? 192; delete over.W; delete over.H;
const codec = await build({ ...configs.s3, ...over });
let seed = 99;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const idx = codec.fields.map((f) => Math.floor(rnd() * f.m));
const browser = await chromium.launch();
const gif = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const attrs = Object.entries(codec.wrap(idx).attrs).map(([k, v]) => `${k}="${v}"`).join(" ");
for (const [label, extra] of [["with filter", ""], ["no filter", "[l]{filter:none!important}"]]) {
	const page = await browser.newPage({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 1 });
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#f0f}</style><style>${codec.css}${extra}</style><img ${attrs} style="position:absolute;left:0;top:0;width:${W}px;height:${H}px" src="${gif}">`);
	const shot = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	const model = codec.render(idx, W, H);
	const y = 40;
	const px = (x) => [0, 1, 2].map((c) => shot.data[(y * shot.info.width + x) * 3 + c]).join(",");
	const mo = (x) => [0, 1, 2].map((c) => Math.round(model[(y * W + x) * 3 + c] * 255)).join(",");
	console.log(label, "x:", [W - 4, W - 3, W - 2, W - 1, W].map((x) => `${x}: got ${px(x)}${x < W ? ` model ${mo(x)}` : ""}`).join(" | "));
	console.log(label, "x:", [0, 1, 2].map((x) => `${x}: got ${px(x)} model ${mo(x)}`).join(" | "));
	await page.close();
}
await browser.close();
