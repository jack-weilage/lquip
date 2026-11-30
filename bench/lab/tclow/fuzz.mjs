// Fuzz check: does the CSS decoder paint what the JS model predicts?
//   bun bench/lab/tclow/fuzz.mjs <config> [<config> ...] [--n 64] [--real]
// Random payloads (uniform over the whole payload range, plus 0 and max) are rendered in Chromium at
// 192x128 (and 128x192 for the last quarter) and compared per pixel with codec.render().
// --real additionally checks the payloads of the 48 corpus images (typical, in-gamut content).
import { createRequire } from "node:module";
import sharp from "sharp";
import { loadCorpus } from "../codec/lib.mjs";
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

export async function compare(browser, codec, payloads, sizes) {
	const cols = 8;
	const cell = 200;
	const page = await browser.newPage({ viewport: { width: cols * cell, height: Math.ceil(payloads.length / cols) * cell }, deviceScaleFactor: 1 });
	const gif = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
	const html = payloads.map((p, i) => {
		const [w, h] = sizes[i];
		const e = codec.wrap(p);
		const attrs = e.attrs ? Object.entries(e.attrs).map(([k, v]) => `${k}="${v}"`).join(" ") : "";
		return `<img ${attrs} style="${e.style ? `${e.style};` : ""}position:absolute;left:${(i % cols) * cell}px;top:${Math.floor(i / cols) * cell}px;width:${w}px;height:${h}px" src="${gif}">`;
	}).join("");
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${codec.css}</style>${html}`);
	const shot = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	let max = 0;
	let sum = 0;
	let count = 0;
	let over4 = 0;
	let worst = null;
	payloads.forEach((p, i) => {
		const [w, h] = sizes[i];
		const model = codec.render(p, w, h);
		let localMax = 0;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
			const got = shot.data[((Math.floor(i / cols) * cell + y) * shot.info.width + (i % cols) * cell + x) * 3 + c];
			const d = Math.abs(got - model[(y * w + x) * 3 + c] * 255);
			sum += d;
			count++;
			if (d > 4) over4++;
			if (d > localMax) localMax = d;
		}
		if (localMax > max) { max = localMax; worst = p; }
	});
	return { max, mean: sum / count, over4: over4 / count, worst };
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const n = args.includes("--n") ? Number(args[args.indexOf("--n") + 1]) : 64;
	const names = args.filter((a) => configs[a]);
	const browser = await chromium.launch();
	let seed = 12345;
	const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
	for (const name of names) {
		const over = Object.fromEntries(args.filter((a) => /^\w+=/.test(a)).map((a) => { const i = a.indexOf("="); return [a.slice(0, i), JSON.parse(a.slice(i + 1))]; }));
		const codec = await build({ ...configs[name], ...over });
		const payloads = [0, codec.total - 1];
		// uniform over [0, total): 53 random bits reduced modulo the payload range
		while (payloads.length < n) payloads.push(Number(((BigInt(Math.floor(rnd() * 2 ** 26)) << 27n) | BigInt(Math.floor(rnd() * 2 ** 27))) % BigInt(codec.total)));
		const sizes = payloads.map((_, i) => (i >= (n * 3) / 4 ? [128, 192] : [192, 128]));
		const r = await compare(browser, codec, payloads, sizes);
		let line = `${name.padEnd(14)} random x${n}: max channel diff ${r.max.toFixed(1)}, mean ${r.mean.toFixed(3)}, pixels off by >4: ${(r.over4 * 100).toFixed(3)}% (worst payload ${r.worst})`;
		if (args.includes("--real")) {
			const images = await loadCorpus();
			const real = images.map((img) => codec.encodeLab(img.lab32, img.w32, img.h32).payload);
			const rs = await compare(browser, codec, real, images.map((img) => (img.portrait ? [128, 192] : [192, 128])));
			line += ` | corpus payloads: max ${rs.max.toFixed(1)}, mean ${rs.mean.toFixed(3)}, >4: ${(rs.over4 * 100).toFixed(3)}%`;
		}
		console.log(line);
	}
	await browser.close();
}
