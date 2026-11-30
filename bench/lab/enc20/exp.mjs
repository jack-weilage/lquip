// Experiment runner: encode the corpus with several encoder option sets, render every payload with
// the SHIPPED decoder css in Chromium through the harness, and print the harness metrics.
// Usage: bun bench/lab/enc20/exp.mjs '{"name":{...options}, ...}' [--corpus corpus] [--css file]
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { loadCorpus, renderInBrowser, score, serializePayload } from "../../lib/harness.mjs";
import { createEncoder } from "./encoder.mjs";
import { srgbToOklab } from "./model.mjs";

export const shippedCss = await readFile(new URL("../../../src/css/lqip-decoder.css", import.meta.url), "utf8");

/** The library's 64px analysis copy (same sharp calls as src/index.ts). */
export async function loadSmall(path) {
	const { data, info } = await sharp(path, { autoOrient: true })
		.resize({ width: 64, height: 64, fit: "inside", withoutEnlargement: true })
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return { data, width: info.width, height: info.height, channels: info.channels };
}

export async function evaluate(images, payloads, css = shippedCss, toPayload = (v) => ({ style: `--lqip:${v}` })) {
	const method = { element: "img", css };
	const { renders, errors } = await renderInBrowser(method, images, payloads.map((v) => serializePayload(toPayload(v))));
	if (errors.length) console.log("console errors", errors.slice(0, 3));
	const per = [];
	for (let i = 0; i < images.length; i++) per.push({ name: images[i].name, value: payloads[i], ...(await score(images[i], renders[i])), ...(await chromaStats(images[i], renders[i])) });
	const mean = (key) => per.reduce((s, r) => s + r[key], 0) / per.length;
	const max = (key) => per.reduce((s, r) => Math.max(s, r[key]), 0);
	return { per, renders, dE: mean("dE"), ssim: mean("ssim"), psnr: mean("psnr"), dEBlur: mean("dEBlur"), cast: mean("cast"), castMax: max("cast"), sat: per.map((r) => r.sat).sort((x, y) => x - y)[per.length >> 1], dL: mean("dL"), dC: mean("dC") };
}

/**
 * Chroma diagnostics that the harness does not report, at 32px:
 *  cast: |mean (a,b) of render - mean (a,b) of source| x100 (global hue / saturation cast)
 *  sat:  mean chroma of render / mean chroma of source (1 = as colourful as the source); the aggregate is the median
 *  dL, dC: mean |dL| x100 and mean chroma distance x100 (the two parts of dE)
 */
export async function chromaStats(image, renderPng) {
	const scale = 32 / Math.max(image.width, image.height);
	const w = Math.max(1, Math.round(image.width * scale));
	const h = Math.max(1, Math.round(image.height * scale));
	const raw = (input) => sharp(input).removeAlpha().toColourspace("srgb").resize({ width: w, height: h, fit: "fill" }).raw().toBuffer();
	const [a, b] = await Promise.all([raw(image.path), raw(renderPng)]);
	let ma = 0, mb = 0, na = 0, nb = 0, ca = 0, cb = 0, dL = 0, dC = 0;
	const n = w * h;
	for (let i = 0; i < n; i++) {
		const p = srgbToOklab(a[i * 3] / 255, a[i * 3 + 1] / 255, a[i * 3 + 2] / 255);
		const q = srgbToOklab(b[i * 3] / 255, b[i * 3 + 1] / 255, b[i * 3 + 2] / 255);
		ma += p[1]; mb += p[2]; na += q[1]; nb += q[2];
		ca += Math.hypot(p[1], p[2]); cb += Math.hypot(q[1], q[2]);
		dL += Math.abs(p[0] - q[0]); dC += Math.hypot(p[1] - q[1], p[2] - q[2]);
	}
	return { cast: (Math.hypot(ma - na, mb - nb) / n) * 100, sat: cb / Math.max(1e-9, ca), dL: (dL / n) * 100, dC: (dC / n) * 100 };
}
export const fmt = (r) => `dE ${r.dE.toFixed(2)}  ssim ${r.ssim.toFixed(3)}  psnr ${r.psnr.toFixed(2)}  dEBlur ${r.dEBlur.toFixed(2)}  | dL ${r.dL.toFixed(2)} dC ${r.dC.toFixed(2)} cast ${r.cast.toFixed(2)} (max ${r.castMax.toFixed(1)}) sat ${r.sat.toFixed(2)}`;

if (import.meta.main) {
	const args = process.argv.slice(2);
	const sets = JSON.parse(args[0]);
	const images = await loadCorpus(undefined, "corpus");
	if (args.includes("--baseline")) {
		const { generateLQIP } = await import("../../../src/index.ts");
		const payloads = [];
		for (const image of images) payloads.push(await generateLQIP(image.path));
		console.log(`${"shipped encoder".padEnd(28)} ${fmt(await evaluate(images, payloads))}`);
	}
	const smalls = [];
	for (const image of images) smalls.push(await loadSmall(image.path));
	for (const [name, options] of Object.entries(sets)) {
		const encoder = createEncoder(options);
		encoder.encode(smalls[0].data, smalls[0].width, smalls[0].height, smalls[0].channels); // warm tables
		const payloads = [];
		const started = performance.now();
		for (let rep = 0; rep < 2; rep++) {
			payloads.length = 0;
			for (const s of smalls) payloads.push(encoder.encode(s.data, s.width, s.height, s.channels));
		}
		const ms = (performance.now() - started) / 2 / smalls.length;
		const r = await evaluate(images, payloads);
		console.log(`${name.padEnd(28)} ${fmt(r)} | ${ms.toFixed(2)} ms/img`);
	}
}
