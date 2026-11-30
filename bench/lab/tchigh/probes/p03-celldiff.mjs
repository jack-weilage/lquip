// Probe 3: where does the cells renderer differ from its JS model? One element per test colour pattern, signed
// difference profiles along x and y.  bun probes/p03-celldiff.mjs [key=value ...]
import { createRequire } from "node:module";
import sharp from "sharp";
import { parseOver } from "../eval.mjs";
import { build } from "../gen.mjs";
import { configs } from "../configs.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const over = parseOver(process.argv.slice(2));
const W = over.W ?? 192, H = over.H ?? 128;
delete over.W; delete over.H;
const base = over.cfg ?? "t2"; delete over.cfg;
const codec = await build({ ...configs[base], ...over });
let seed = 99;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const idx = codec.fields.map((f) => Math.floor(rnd() * f.m));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 1 });
const gif = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const attrs = Object.entries(codec.wrap(idx).attrs).map(([k, v]) => `${k}="${v}"`).join(" ");
await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${codec.css}</style><img ${attrs} style="position:absolute;left:0;top:0;width:${W}px;height:${H}px" src="${gif}">`);
const shot = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
await browser.close();
const model = codec.render(idx, W, H);
const colX = new Float64Array(W), colA = new Float64Array(W), rowY = new Float64Array(H), rowA = new Float64Array(H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
	const d = shot.data[(y * shot.info.width + x) * 3 + c] - model[(y * W + x) * 3 + c] * 255;
	colX[x] += d / (3 * H); colA[x] += Math.abs(d) / (3 * H); rowY[y] += d / (3 * W); rowA[y] += Math.abs(d) / (3 * W);
}
console.log("mean |diff| per x:", Array.from(colA, (v) => v.toFixed(1)).join(" "));
console.log("mean |diff| per y:", Array.from(rowA, (v) => v.toFixed(1)).join(" "));
console.log("overall mean |diff|", (colA.reduce((a, b) => a + b, 0) / W).toFixed(3));
