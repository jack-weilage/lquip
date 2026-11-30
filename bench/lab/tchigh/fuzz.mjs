// Fuzz check: does the CSS decoder paint what the JS model predicts?
//   bun bench/lab/tchigh/fuzz.mjs <config> [<config> ...] [key=value ...] [--n 64] [--real] [--dump file.png]
// Random payloads (every field uniform, plus all-zero and all-max) are rendered in Chromium at 192x128 (128x192 for the
// last quarter) and compared per pixel with codec.render(). --real adds the payloads of the 48 corpus images.
import { createRequire } from "node:module";
import sharp from "sharp";
import { loadCorpus } from "../codec/lib.mjs";
import { configs } from "./configs.mjs";
import { parseOver } from "./eval.mjs";
import { build } from "./gen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

export async function compare(browser, codec, idxs, sizes, dump) {
	const cols = 8;
	const cell = Math.max(...sizes.flat()) + 8;
	const page = await browser.newPage({ viewport: { width: cols * cell, height: Math.ceil(idxs.length / cols) * cell }, deviceScaleFactor: 1 });
	const errors = [];
	page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
	const gif = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
	const html = idxs.map((idx, i) => {
		const [w, h] = sizes[i];
		const attrs = Object.entries(codec.wrap(idx).attrs).map(([k, v]) => `${k}="${v}"`).join(" ");
		return `<img ${attrs} style="position:absolute;left:${(i % cols) * cell}px;top:${Math.floor(i / cols) * cell}px;width:${w}px;height:${h}px" src="${gif}">`;
	}).join("");
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${codec.css}</style>${html}`);
	const png = await page.screenshot({ type: "png" });
	if (dump) await sharp(png).toFile(dump);
	const shot = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	let max = 0, sum = 0, count = 0, over4 = 0, worst = -1;
	idxs.forEach((idx, i) => {
		const [w, h] = sizes[i];
		const model = codec.render(idx, w, h);
		let localMax = 0;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
			const got = shot.data[((Math.floor(i / cols) * cell + y) * shot.info.width + (i % cols) * cell + x) * 3 + c];
			const d = Math.abs(got - model[(y * w + x) * 3 + c] * 255);
			sum += d; count++;
			if (d > 4) over4++;
			if (d > localMax) localMax = d;
		}
		if (localMax > max) { max = localMax; worst = i; }
	});
	return { max, mean: sum / count, over4: over4 / count, worst, errors };
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const n = args.includes("--n") ? Number(args[args.indexOf("--n") + 1]) : 64;
	const dump = args.includes("--dump") ? args[args.indexOf("--dump") + 1] : null;
	const names = args.filter((a) => configs[a]);
	const big = args.includes("--big"); // 384x256 elements instead of 192x128: tile seams weigh less in the statistics
	const [SW, SH] = big ? [384, 256] : [192, 128];
	const over = parseOver(args);
	const browser = await chromium.launch();
	let seed = 12345;
	const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
	for (const name of names) {
		const codec = await build({ ...configs[name], ...over });
		const idxs = [codec.fields.map(() => 0), codec.fields.map((f) => f.m - 1)];
		while (idxs.length < n) idxs.push(codec.fields.map((f) => Math.floor(rnd() * f.m)));
		// round trip of the packing itself
		for (const idx of idxs) { const back = codec.unpack(codec.pack(idx)); if (back.some((v, i) => v !== idx[i])) throw new Error("pack/unpack mismatch"); const p = codec.pack(idx); if (codec.cfg.carrier === "sorted" && p.some((v, i) => i && v <= p[i - 1])) throw new Error("words not ascending"); }
		const sizes = idxs.map((_, i) => (i >= (n * 3) / 4 ? [SH, SW] : [SW, SH]));
		const r = await compare(browser, codec, idxs, sizes, dump);
		let text = `${name.padEnd(14)} random x${n}: max channel diff ${r.max.toFixed(1)}, mean ${r.mean.toFixed(3)}, pixels off by >4: ${(r.over4 * 100).toFixed(3)}% (worst #${r.worst})${r.errors.length ? ` ERRORS ${r.errors[0]}` : ""}`;
		if (args.includes("--real")) {
			const images = await loadCorpus();
			const real = images.map((img) => Array.from(codec.encodeLab(img.lab32, img.w32, img.h32).idx));
			const rs = await compare(browser, codec, real, images.map((img) => (img.portrait ? [SH, SW] : [SW, SH])), dump ? dump.replace(".png", "-real.png") : null);
			text += ` | corpus payloads: max ${rs.max.toFixed(1)}, mean ${rs.mean.toFixed(3)}, >4: ${(rs.over4 * 100).toFixed(3)}%`;
		}
		console.log(text);
	}
	await browser.close();
}
