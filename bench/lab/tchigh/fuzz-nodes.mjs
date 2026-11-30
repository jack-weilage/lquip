// Exact decode check for the cells renderer: with the blur filter switched off, every cell is a flat colour, so the pixel
// at each cell centre must equal alpha * decoded node colour + (1 - alpha) * white. This isolates the CSS arithmetic
// (unpack, dequantise, both 1-D transforms, oklab conversion) from blur and tile-seam effects.
//   bun bench/lab/tchigh/fuzz-nodes.mjs <config> [<config> ...] [--n 64]
import { createRequire } from "node:module";
import sharp from "sharp";
import { loadCorpus } from "../codec/lib.mjs";
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";
import { oklabToSrgb } from "./lib.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const args = process.argv.slice(2);
const n = args.includes("--n") ? Number(args[args.indexOf("--n") + 1]) : 64;
const browser = await chromium.launch();
let seed = 4242;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const images = await loadCorpus();
for (const name of args.filter((a) => configs[a])) {
	const codec = await build(configs[name]);
	if (codec.rnd.kind !== "cells") { console.log(name, "skipped (not the cells renderer)"); continue; }
	const [nx, ny] = codec.cfg.nodes;
	const idxs = [codec.fields.map(() => 0), codec.fields.map((f) => f.m - 1)];
	while (idxs.length < n) idxs.push(codec.fields.map((f) => Math.floor(rnd() * f.m)));
	for (const img of images) idxs.push(Array.from(codec.encodeLab(img.lab32, img.w32, img.h32, { refine: false }).idx));
	const W = nx * 16, H = ny * 16, cols = 8, cell = W + 8;
	const page = await browser.newPage({ viewport: { width: cols * cell, height: Math.ceil(idxs.length / cols) * (H + 8) }, deviceScaleFactor: 1 });
	const gif = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
	const html = idxs.map((idx, i) => `<img ${Object.entries(codec.wrap(idx).attrs).map(([k, v]) => `${k}="${v}"`).join(" ")} style="position:absolute;left:${(i % cols) * cell}px;top:${Math.floor(i / cols) * (H + 8)}px;width:${W}px;height:${H}px" src="${gif}">`).join("");
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${codec.css}[l]{filter:none!important}</style>${html}`);
	const shot = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	const rgb = new Float64Array(3);
	const a = codec.cfg.alpha;
	let max = [0, 0], sum = [0, 0], count = [0, 0];
	idxs.forEach((idx, i) => {
		const ctl = codec.controls(idx);
		const set = i < n ? 0 : 1;
		for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
			oklabToSrgb(ctl.L[j * nx + k], ctl.a[j * nx + k], ctl.b[j * nx + k], rgb, 0);
			const x = (i % cols) * cell + k * 16 + 8, y = Math.floor(i / cols) * (H + 8) + j * 16 + 8;
			for (let c = 0; c < 3; c++) {
				const d = Math.abs(shot.data[(y * shot.info.width + x) * 3 + c] - (a * rgb[c] * 255 + (1 - a) * 255));
				sum[set] += d; count[set]++;
				if (d > max[set]) max[set] = d;
			}
		}
	});
	console.log(`${name.padEnd(18)} node colours, ${n} random payloads: max channel diff ${max[0].toFixed(2)}, mean ${(sum[0] / count[0]).toFixed(3)} | 48 corpus payloads: max ${max[1].toFixed(2)}, mean ${(sum[1] / count[1]).toFixed(3)}`);
}
await browser.close();
