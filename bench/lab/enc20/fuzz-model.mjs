// Fuzz: JS forward model vs real Chromium pixels of the shipped decoder, over random payloads.
// Usage: bun bench/lab/enc20/fuzz-model.mjs [n=1024]
import { readFile } from "node:fs/promises";
import { chromium, samplePayloads, shoot, tile } from "./chrome.mjs";
import { masks, render } from "./model.mjs";

const css = await readFile(new URL("../../../src/css/lqip-decoder.css", import.meta.url), "utf8");
const n = Number(process.argv[2] ?? 1024);
const browser = await chromium.launch();
for (const [w, h] of [[120, 80], [64, 96], [96, 96]]) {
	const values = samplePayloads(n, w);
	const shot = await shoot(browser, css, values.map((v) => `style="--lqip:${v - 2 ** 19}"`), { w, h });
	const lm = masks(w, h);
	let max = 0;
	let sum = 0;
	let count = 0;
	let over1 = 0;
	let over2 = 0;
	let signed = 0;
	const hist = new Array(12).fill(0);
	for (let k = 0; k < values.length; k++) {
		const got = tile(shot, k);
		const want = render(values[k] - 2 ** 19, w, h, undefined, lm);
		for (let i = 0; i < got.length; i++) {
			const d = got[i] - want[i] * 255;
			const e = Math.abs(d);
			sum += e;
			signed += d;
			count++;
			if (e > max) max = e;
			if (e > 1.5) over1++;
			if (e > 2.5) over2++;
			hist[Math.min(11, Math.floor(e * 2))]++;
		}
	}
	console.log(`${w}x${h}: ${values.length} payloads, max |chromium - model| = ${max.toFixed(2)}/255, mean abs ${(sum / count).toFixed(3)}, mean signed ${(signed / count).toFixed(3)}, >1.5: ${((over1 / count) * 100).toFixed(3)}%, >2.5: ${((over2 / count) * 100).toFixed(4)}%  errors: ${shot.errors.length}`);
}
// The encoder's own tables (18x12 grid, 2x2 supersampled blobs) against Chromium box-averaged to that grid.
{
	const { createEncoder } = await import("./encoder.mjs");
	const enc = createEncoder();
	const { gridW, gridH } = enc.options;
	const B = 8;
	const [w, h] = [gridW * B, gridH * B];
	const values = samplePayloads(n, 99);
	const shot = await shoot(browser, css, values.map((v) => `style="--lqip:${v - 2 ** 19}"`), { w, h, cols: 16 });
	let max = 0;
	let sum = 0;
	let count = 0;
	for (let k = 0; k < values.length; k++) {
		const got = tile(shot, k);
		const want = enc.render(values[k] - 2 ** 19);
		for (let gy = 0; gy < gridH; gy++) for (let gx = 0; gx < gridW; gx++) for (let c = 0; c < 3; c++) {
			let s = 0;
			for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) s += got[((gy * B + y) * w + gx * B + x) * 3 + c];
			const e = Math.abs(s / (B * B) - want[(gy * gridW + gx) * 3 + c] * 255);
			sum += e;
			count++;
			if (e > max) max = e;
		}
	}
	console.log(`encoder.mjs forward model on its ${gridW}x${gridH} grid vs Chromium ${w}x${h} box-averaged: ${values.length} payloads, max ${max.toFixed(2)}/255, mean abs ${(sum / count).toFixed(3)}`);
}
await browser.close();
