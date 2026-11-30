// Shared evaluation harness for CSS-only LQIP experiments.
//
// A method is a module in bench/methods/<id>.mjs exporting:
//
//   export const id = "my-method";
//   export const description = "one line";
//   export const css = `...`;                 // decoder stylesheet, a one-time cost per site
//   export const element = "img";             // optional: "img" (default) or "div"
//   export async function encode(imagePath, ctx) {
//     // ctx.sharp is the sharp module, ctx.name the image name.
//     return { style: "--lqip:12345" };       // and/or { attrs: { "data-lqip": "…" }, inner: "<i></i>" }
//   }
//
// Instead of `css` + `encode`, an oracle method may export `renderPixels(imagePath, width, height,
// ctx)` returning a sharp instance; it bypasses the browser and exists only for calibration.
//
// The harness renders every image's placeholder in real Chromium, crops it out of a screenshot
// and scores it against the source image.

import { mkdir, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, parse } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";
import sharp from "sharp";

const require = createRequire(import.meta.url);

export const BENCH_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
export const CORPUS_DIR = join(BENCH_DIR, "images", "corpus");
export const OUT_DIR = join(BENCH_DIR, "out");

/** Longest side of the rendered placeholder, in CSS pixels. */
export const RENDER_LONG = 384;
/** Size of a layout cell on the screenshot page. */
const CELL = RENDER_LONG + 16;
const COLUMNS = 8;
/** A 1×1 transparent GIF, so <img> placeholders are rendered without a broken image icon. */
const BLANK_GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

/**
 * Lists the images of a set: "corpus" (the default, used while developing a method) or "holdout"
 * (COCO val2017 photos that no method was tuned against, for final scoring).
 */
export async function loadCorpus(filter, corpus = "corpus") {
	const corpusDir = join(BENCH_DIR, "images", corpus);
	const files = (await readdir(corpusDir)).filter((f) => /\.(jpe?g|png|webp)$/.test(f)).sort();
	const images = [];
	for (const file of files) {
		const name = parse(file).name;
		if (filter && !filter.includes(name)) continue;
		const path = join(corpusDir, file);
		const meta = await sharp(path).metadata();
		const scale = RENDER_LONG / Math.max(meta.width, meta.height);
		images.push({
			name,
			path,
			width: meta.width,
			height: meta.height,
			renderWidth: Math.round(meta.width * scale),
			renderHeight: Math.round(meta.height * scale),
		});
	}
	return images;
}

export async function loadMethod(id) {
	const module = await import(join(BENCH_DIR, "methods", `${id}.mjs`));
	return { element: "img", ...module, id: module.id ?? id };
}

function escapeAttr(value) {
	return String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}

/** Serialises what a method adds to one image's markup, and counts its bytes. */
export function serializePayload(encoded) {
	const attrs = { ...(encoded.attrs ?? {}) };
	if (encoded.style != null) attrs.style = encoded.style;
	const attrText = Object.entries(attrs)
		.map(([key, value]) => `${key}="${escapeAttr(value)}"`)
		.join(" ");
	const inner = encoded.inner ?? "";
	return {
		attrs,
		attrText,
		inner,
		// Bytes this method adds to the HTML per image: the attributes plus any extra child markup.
		bytes: Buffer.byteLength(attrText) + Buffer.byteLength(inner),
	};
}

export function cssSizes(css) {
	const buffer = Buffer.from(css);
	return {
		raw: buffer.length,
		gzip: gzipSync(buffer, { level: 9 }).length,
		brotli: brotliCompressSync(buffer).length,
	};
}

/** Renders placeholders in Chromium. Returns one raw-RGB sharp instance source per image. */
export async function renderInBrowser(method, images, payloads) {
	const { chromium } = require("playwright");
	const browser = await chromium.launch();
	try {
		const rows = Math.ceil(images.length / COLUMNS);
		const page = await browser.newPage({
			viewport: { width: COLUMNS * CELL, height: rows * CELL },
			deviceScaleFactor: 1,
		});
		const errors = [];
		page.on("console", (message) => {
			if (message.type() === "error") errors.push(message.text());
		});
		const cells = images.map((image, index) => {
			const { attrs, inner } = payloads[index];
			const left = (index % COLUMNS) * CELL;
			const top = Math.floor(index / COLUMNS) * CELL;
			const userStyle = attrs.style ? `${attrs.style};` : "";
			const others = Object.entries(attrs)
				.filter(([key]) => key !== "style")
				.map(([key, value]) => `${key}="${escapeAttr(value)}"`)
				.join(" ");
			// The harness positions each element; the method's own style comes first, exactly as
			// the method would emit it, and harness layout is appended after.
			const layout = `position:absolute;left:${left}px;top:${top}px;width:${image.renderWidth}px;height:${image.renderHeight}px;display:block`;
			const style = `style="${escapeAttr(userStyle + layout)}"`;
			return method.element === "div"
				? `<div ${others} ${style}>${inner}</div>`
				: `<img ${others} ${style} src="${BLANK_GIF}" width="${image.width}" height="${image.height}">`;
		});
		await page.setContent(
			`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#fff}</style><style>${method.css}</style></head><body>${cells.join("\n")}</body></html>`,
		);
		await page.evaluate(() => document.fonts.ready);
		// A method may ask for time to settle (export const settleMs), e.g. when it shows itself a few frames late.
		if (method.settleMs) await page.waitForTimeout(method.settleMs);
		const screenshot = await page.screenshot({ type: "png" });
		const renders = [];
		for (let index = 0; index < images.length; index++) {
			const image = images[index];
			renders.push(
				await sharp(screenshot)
					.extract({
						left: (index % COLUMNS) * CELL,
						top: Math.floor(index / COLUMNS) * CELL,
						width: image.renderWidth,
						height: image.renderHeight,
					})
					.png()
					.toBuffer(),
			);
		}
		return { renders, errors };
	} finally {
		await browser.close();
	}
}

// ---------------------------------------------------------------------------------------------
// Metrics

function srgbToLinear(value) {
	const v = value / 255;
	return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
}

function toOklab(r, g, b) {
	const lr = srgbToLinear(r);
	const lg = srgbToLinear(g);
	const lb = srgbToLinear(b);
	const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
	const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
	const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
}

async function rawRgb(input, width, height, blurSigma) {
	let pipeline = sharp(input)
		.removeAlpha()
		.toColourspace("srgb")
		.resize({ width, height, fit: "fill" });
	if (blurSigma) pipeline = pipeline.blur(blurSigma);
	return pipeline.raw().toBuffer();
}

function psnr(a, b) {
	let sum = 0;
	for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
	const mse = sum / a.length;
	return mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse);
}

/** Mean Euclidean distance in Oklab, ×100 (so ≈2 is a just-noticeable difference). */
function meanDeltaE(a, b) {
	let sum = 0;
	const pixels = a.length / 3;
	for (let i = 0; i < a.length; i += 3) {
		const p = toOklab(a[i], a[i + 1], a[i + 2]);
		const q = toOklab(b[i], b[i + 1], b[i + 2]);
		sum += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
	}
	return (sum / pixels) * 100;
}

/** Mean SSIM of the luma channel, 7×7 uniform windows. */
function ssim(a, b, width, height) {
	const luma = (data) => {
		const out = new Float64Array(width * height);
		for (let i = 0; i < out.length; i++) {
			out[i] = 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
		}
		return out;
	};
	const x = luma(a);
	const y = luma(b);
	const size = 7;
	const c1 = (0.01 * 255) ** 2;
	const c2 = (0.03 * 255) ** 2;
	let total = 0;
	let count = 0;
	for (let top = 0; top + size <= height; top++) {
		for (let left = 0; left + size <= width; left++) {
			let sx = 0;
			let sy = 0;
			let sxx = 0;
			let syy = 0;
			let sxy = 0;
			for (let dy = 0; dy < size; dy++) {
				for (let dx = 0; dx < size; dx++) {
					const index = (top + dy) * width + left + dx;
					sx += x[index];
					sy += y[index];
					sxx += x[index] * x[index];
					syy += y[index] * y[index];
					sxy += x[index] * y[index];
				}
			}
			const n = size * size;
			const mx = sx / n;
			const my = sy / n;
			const vx = sxx / n - mx * mx;
			const vy = syy / n - my * my;
			const cov = sxy / n - mx * my;
			total +=
				((2 * mx * my + c1) * (2 * cov + c2)) / ((mx * mx + my * my + c1) * (vx + vy + c2));
			count++;
		}
	}
	return total / count;
}

function evalSize(image, longSide) {
	const scale = longSide / Math.max(image.width, image.height);
	return [
		Math.max(1, Math.round(image.width * scale)),
		Math.max(1, Math.round(image.height * scale)),
	];
}

/**
 * Scores a rendered placeholder against the source image.
 *
 * - psnr:    dB, sRGB, both downscaled to 64px on the longest side. Higher is better.
 * - dE:      mean Oklab ΔE×100, both downscaled to 32px. Lower is better. Headline colour metric.
 * - ssim:    luma SSIM, both downscaled to 32px. Higher is better. Headline structure metric.
 * - dEBlur:  mean Oklab ΔE×100 at 64px against a Gaussian-blurred source (sigma = 3% of the
 *            longest side), i.e. distance from an "ideal blurry placeholder". Lower is better.
 */
export async function score(image, renderPng) {
	const [w64, h64] = evalSize(image, 64);
	const [w32, h32] = evalSize(image, 32);
	const [ref64, out64, ref32, out32, blur64] = await Promise.all([
		rawRgb(image.path, w64, h64),
		rawRgb(renderPng, w64, h64),
		rawRgb(image.path, w32, h32),
		rawRgb(renderPng, w32, h32),
		rawRgb(image.path, w64, h64, 64 * 0.03),
	]);
	return {
		psnr: psnr(ref64, out64),
		dE: meanDeltaE(ref32, out32),
		ssim: ssim(ref32, out32, w32, h32),
		dEBlur: meanDeltaE(blur64, out64),
	};
}

function mean(values) {
	return values.reduce((a, b) => a + b, 0) / values.length;
}

// ---------------------------------------------------------------------------------------------
// Running a method end to end

export async function runMethod(
	id,
	{ filter, save = true, quiet = false, corpus = "corpus" } = {},
) {
	const method = await loadMethod(id);
	const images = await loadCorpus(filter, corpus);
	const ctx = { sharp };
	let renders;
	const payloads = [];
	let errors = [];
	let encodeMs = 0;

	if (method.renderPixels) {
		renders = [];
		for (const image of images) {
			const out = await method.renderPixels(
				image.path,
				image.renderWidth,
				image.renderHeight,
				{
					...ctx,
					name: image.name,
				},
			);
			renders.push(await out.png().toBuffer());
			payloads.push({ attrs: {}, attrText: "", inner: "", bytes: 0 });
		}
	} else {
		const started = performance.now();
		for (const image of images) {
			payloads.push(
				serializePayload(await method.encode(image.path, { ...ctx, name: image.name })),
			);
		}
		encodeMs = (performance.now() - started) / images.length;
		({ renders, errors } = await renderInBrowser(method, images, payloads));
	}

	const perImage = [];
	for (let index = 0; index < images.length; index++) {
		const metrics = await score(images[index], renders[index]);
		perImage.push({
			name: images[index].name,
			bytes: payloads[index].bytes,
			payload: payloads[index].attrText + payloads[index].inner,
			...metrics,
		});
	}

	const aggregate = {
		psnr: mean(perImage.map((r) => r.psnr)),
		dE: mean(perImage.map((r) => r.dE)),
		ssim: mean(perImage.map((r) => r.ssim)),
		dEBlur: mean(perImage.map((r) => r.dEBlur)),
		bytesMean: mean(perImage.map((r) => r.bytes)),
		bytesMax: Math.max(...perImage.map((r) => r.bytes)),
	};
	const result = {
		id: method.id,
		corpus,
		description: method.description ?? "",
		element: method.element,
		oracle: Boolean(method.renderPixels),
		bitsPerImage: method.bits ?? null,
		css: method.css ? cssSizes(method.css) : null,
		encodeMsPerImage: encodeMs,
		images: images.length,
		aggregate,
		perImage,
		consoleErrors: errors,
	};

	if (save) {
		const dir = join(OUT_DIR, method.id);
		await mkdir(join(dir, "renders"), { recursive: true });
		await writeFile(
			join(
				dir,
				filter
					? "results.partial.json"
					: corpus === "corpus"
						? "results.json"
						: `results.${corpus}.json`,
			),
			JSON.stringify(result, null, "\t"),
		);
		for (let index = 0; index < images.length; index++) {
			await writeFile(join(dir, "renders", `${images[index].name}.png`), renders[index]);
		}
	}
	if (!quiet) printResult(result);
	return result;
}

export function printResult(result) {
	const a = result.aggregate;
	const css = result.css
		? `css ${result.css.raw}B raw / ${result.css.brotli}B br`
		: "oracle (no css)";
	console.log(
		`${result.id}: dE ${a.dE.toFixed(2)}  ssim ${a.ssim.toFixed(3)}  psnr ${a.psnr.toFixed(2)}  dEBlur ${a.dEBlur.toFixed(2)}  | ${a.bytesMean.toFixed(1)} B/img (max ${a.bytesMax}) | ${css} | ${result.images} images`,
	);
	if (result.consoleErrors.length)
		console.log("console errors:", result.consoleErrors.slice(0, 5));
}

/** Builds a contact sheet: one row per image, columns are the source then each method's render. */
export async function contactSheet(ids, { filter, tile = 192, output, corpus = "corpus" } = {}) {
	const images = await loadCorpus(filter, corpus);
	const gap = 6;
	const columns = ids.length + 1;
	const perRow = Math.max(1, Math.floor(2400 / (columns * (tile + gap) + 18)));
	const groupWidth = columns * (tile + gap) + 18;
	const rows = Math.ceil(images.length / perRow);
	const composites = [];
	for (let index = 0; index < images.length; index++) {
		const image = images[index];
		const scale = tile / Math.max(image.width, image.height);
		const w = Math.round(image.width * scale);
		const h = Math.round(image.height * scale);
		const baseLeft = (index % perRow) * groupWidth;
		const top = Math.floor(index / perRow) * (tile + gap);
		const sources = [
			image.path,
			...ids.map((id) => join(OUT_DIR, id, "renders", `${image.name}.png`)),
		];
		for (let column = 0; column < sources.length; column++) {
			composites.push({
				input: await sharp(sources[column])
					.resize({ width: w, height: h, fit: "fill" })
					.png()
					.toBuffer(),
				left: baseLeft + column * (tile + gap),
				top,
			});
		}
	}
	const sheet = sharp({
		create: {
			width: Math.min(perRow, images.length) * groupWidth,
			height: rows * (tile + gap),
			channels: 3,
			background: "#ffffff",
		},
	}).composite(composites);
	const path = output ?? join(OUT_DIR, `sheet-${ids.join("+")}.png`);
	await mkdir(dirname(path), { recursive: true });
	await sheet.png().toFile(path);
	return path;
}
