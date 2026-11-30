// Shared helpers of the chroma lab: image sets with a 16 px source, model-side colour metrics that mirror
// bench/lab/critic/metrics.mjs (chroma-only error, cast, saturation ratio at 16 px on the long side).
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { fastScore, prepareImage, rgbToLabPlanar as rgb8ToLab } from "../../codec/lib.mjs";
import { loadCorpus as harnessLoad } from "../../../lib/harness.mjs";
import { toRgb8 } from "../../tclow/lib.mjs";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const BENCH = join(HERE, "..", "..", "..");
const size = (W, H, long) => { const s = long / Math.max(W, H); return [Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s))]; };

const setCache = new Map();
/** images of "corpus" | "holdout" with ref32/lab32/ref64 (codec lab fields) plus w16,h16,lab16 (planar Oklab of the 16 px source) */
export async function loadSet(name = "corpus") {
	if (setCache.has(name)) return setCache.get(name);
	const list = await harnessLoad(null, name);
	const out = [];
	for (const im of list) {
		const img = await prepareImage(im.path);
		const [w16, h16] = size(img.width, img.height, 16);
		const s16 = new Uint8Array(await sharp(im.path).removeAlpha().toColourspace("srgb").resize({ width: w16, height: h16, fit: "fill" }).raw().toBuffer());
		out.push({ ...img, w16, h16, lab16: rgb8ToLab(s16) });
	}
	setCache.set(name, out);
	return out;
}
/** colour metrics of one image from a model render function render(w,h) -> interleaved gamma sRGB floats */
export function colour16(img, render) {
	const lab = rgb8ToLab(toRgb8(render(img.w16, img.h16)));
	const P = img.w16 * img.h16;
	const s = img.lab16;
	let chroma = 0, cs = 0, cr = 0, ma = 0, mb = 0;
	for (let p = 0; p < P; p++) {
		chroma += Math.hypot(lab[P + p] - s[P + p], lab[2 * P + p] - s[2 * P + p]);
		cs += Math.hypot(s[P + p], s[2 * P + p]);
		cr += Math.hypot(lab[P + p], lab[2 * P + p]);
		ma += lab[P + p] - s[P + p]; mb += lab[2 * P + p] - s[2 * P + p];
	}
	return { chroma: (chroma / P) * 100, cast: (Math.hypot(ma, mb) / P) * 100, satSrc: (cs / P) * 100, satOut: (cr / P) * 100 };
}
/** full model-side row: harness-equivalent dE/ssim/psnr/dEBlur + colour metrics */
export function scoreModel(img, render) {
	return { name: img.name, ...fastScore(img, toRgb8(render(img.w32, img.h32)), toRgb8(render(img.w64, img.h64))), ...colour16(img, render) };
}
export function agg(rows) {
	const m = (k) => rows.reduce((a, r) => a + r[k], 0) / rows.length;
	return { dE: m("dE"), ssim: m("ssim"), psnr: m("psnr"), dEBlur: m("dEBlur"), chroma: m("chroma"), cast: m("cast"), sat: m("satOut") / m("satSrc") };
}
export const fmt = (a) => `dE ${a.dE.toFixed(3)} ssim ${a.ssim.toFixed(3)} chroma ${a.chroma.toFixed(2)} cast ${a.cast.toFixed(2)} sat ${a.sat.toFixed(2)}`;
