// font2audit shared helpers (independent audit of track font2). Read-only use of bench/methods and bench/lib.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCorpus, loadMethod } from "../../../lib/harness.mjs";
const require = createRequire(import.meta.url);
export const { chromium } = require("playwright");
export const sharp = (await import("sharp")).default;
export const HERE = dirname(fileURLToPath(import.meta.url));
export const OUT = join(HERE, "out");

/** Payload items for a method: [{name, attr, text, w, h, aspect, path}] */
export async function items(id, corpus = "corpus", limit = 1e9) {
	const m = await loadMethod(id);
	const imgs = (await loadCorpus(undefined, corpus)).slice(0, limit);
	const out = [];
	for (const im of imgs) {
		const e = await m.encode(im.path, { sharp, name: im.name });
		if (e.attrs) { const [[attr, text]] = Object.entries(e.attrs); out.push({ name: im.name, attr, text, w: im.width, h: im.height, aspect: im.width / im.height, path: im.path, style: e.style }); }
		else out.push({ name: im.name, style: e.style, w: im.width, h: im.height, aspect: im.width / im.height, path: im.path });
	}
	return { method: m, css: m.css, items: out };
}
export const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
/** raw RGB of a png buffer (optionally cropped) */
export async function raw(png, box) {
	let p = sharp(png).removeAlpha();
	if (box) p = p.extract({ left: Math.round(box.x), top: Math.round(box.y), width: Math.round(box.w), height: Math.round(box.h) });
	const { data, info } = await p.raw().toBuffer({ resolveWithObject: true });
	return { data, w: info.width, h: info.height };
}
/** mean / max abs channel diff between two raw RGB buffers of the same size */
export function diff(a, b) {
	if (a.w !== b.w || a.h !== b.h) return { mean: NaN, max: NaN, note: `size ${a.w}x${a.h} vs ${b.w}x${b.h}` };
	let s = 0, mx = 0, n = 0;
	for (let i = 0; i < a.data.length; i++) { const d = Math.abs(a.data[i] - b.data[i]); s += d; if (d > mx) mx = d; if (d > 8) n++; }
	return { mean: +(s / a.data.length).toFixed(2), max: mx, frac8: +(n / a.data.length).toFixed(4) };
}
/** resize a png crop to WxH raw RGB (for cross-size comparison) */
export async function rawAt(png, box, W, H) {
	let p = sharp(png).removeAlpha();
	if (box) p = p.extract({ left: Math.round(box.x), top: Math.round(box.y), width: Math.round(box.w), height: Math.round(box.h) });
	const { data, info } = await p.resize({ width: W, height: H, fit: "fill", kernel: "cubic" }).raw().toBuffer({ resolveWithObject: true });
	return { data, w: info.width, h: info.height };
}
