// Calibration (not CSS): what would an unquantised placeholder score if lightness and chroma were
// carried at DIFFERENT resolutions? This is the design question behind Rada's scheme (6 luma cells +
// 1 colour), ThumbHash (7x7-ish luma DCT + 3x3 chroma) and JPEG chroma subsampling.
// Each config: Oklab L at Lw x Lh, Oklab a/b at Cw x Ch, bicubic upscale, scored with the harness metrics.
// Usage: bun bench/lab/priorart/probes/oracle-lumachroma.mjs
import sharp from "sharp";
import { loadCorpus, score } from "../../../lib/harness.mjs";
import { oklabToSrgb, srgbToOklab } from "../lib.mjs";

const configs = [
	[3, 2, 1, 1],
	[3, 2, 2, 1],
	[3, 2, 2, 2],
	[3, 2, 3, 2],
	[4, 3, 1, 1],
	[4, 3, 2, 2],
	[4, 3, 4, 3],
	[6, 4, 1, 1],
	[6, 4, 2, 2],
	[6, 4, 3, 2],
	[6, 4, 6, 4],
	[8, 6, 1, 1],
	[8, 6, 2, 2],
	[8, 6, 3, 2],
	[8, 6, 4, 3],
	[8, 6, 8, 6],
	[12, 8, 3, 2],
	[12, 8, 4, 3],
	[12, 8, 6, 4],
	[16, 11, 4, 3],
	[16, 11, 6, 4],
];

// Lab planes are stored as 8-bit images so sharp can do the bicubic upscale.
const encL = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
const encC = (v) => Math.round(Math.min(1, Math.max(0, (v + 0.5) / 1)) * 255);

async function labPlane(path, w, h) {
	const data = await sharp(path).removeAlpha().toColourspace("srgb").resize({ width: w, height: h, fit: "fill" }).raw().toBuffer();
	const out = Buffer.alloc(w * h * 3);
	for (let i = 0; i < w * h; i++) {
		const [L, a, b] = srgbToOklab(data[i * 3] / 255, data[i * 3 + 1] / 255, data[i * 3 + 2] / 255);
		out[i * 3] = encL(L);
		out[i * 3 + 1] = encC(a);
		out[i * 3 + 2] = encC(b);
	}
	return out;
}
const upscale = (buf, w, h, W, H) =>
	w === 1 && h === 1
		? Promise.resolve(Buffer.alloc(W * H * 3).map((_, i) => buf[i % 3]))
		: sharp(buf, { raw: { width: w, height: h, channels: 3 } }).resize({ width: W, height: H, fit: "fill", kernel: "cubic" }).raw().toBuffer();

const images = await loadCorpus();
console.log("L grid  ab grid   dE     ssim   psnr   dEBlur");
for (const [lw, lh, cw, ch] of configs) {
	const sums = { dE: 0, ssim: 0, psnr: 0, dEBlur: 0 };
	for (const image of images) {
		const portrait = image.height > image.width;
		const [LW, LH] = portrait ? [lh, lw] : [lw, lh];
		const [CW, CH] = portrait ? [ch, cw] : [cw, ch];
		const W = image.renderWidth;
		const H = image.renderHeight;
		const lum = await upscale(await labPlane(image.path, LW, LH), LW, LH, W, H);
		const chr = await upscale(await labPlane(image.path, CW, CH), CW, CH, W, H);
		const rgb = Buffer.alloc(W * H * 3);
		for (let i = 0; i < W * H; i++) {
			const [r, g, b] = oklabToSrgb(lum[i * 3] / 255, chr[i * 3 + 1] / 255 - 0.5, chr[i * 3 + 2] / 255 - 0.5);
			rgb[i * 3] = Math.round(r * 255);
			rgb[i * 3 + 1] = Math.round(g * 255);
			rgb[i * 3 + 2] = Math.round(b * 255);
		}
		const png = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
		const s = await score(image, png);
		for (const k in sums) sums[k] += s[k] / images.length;
	}
	console.log(`${`${lw}x${lh}`.padEnd(7)} ${`${cw}x${ch}`.padEnd(8)} ${sums.dE.toFixed(2).padStart(6)} ${sums.ssim.toFixed(3).padStart(6)} ${sums.psnr.toFixed(2).padStart(6)} ${sums.dEBlur.toFixed(2).padStart(6)}`);
}
