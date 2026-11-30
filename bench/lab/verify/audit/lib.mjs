// Shared helpers for the audit checks.
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
const require = createRequire(import.meta.url);
export const HERE = dirname(fileURLToPath(import.meta.url));
export const BENCH = join(HERE, "..", "..", "..");
export const OUT = join(HERE, "out");
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
export const METHODS = ["baseline","lab-enc20-cast","lab-enc20-fn","lab-enc20-attr","lab-tclow-sep-d6","lab-tclow-dct-d8","lab-tclow-dct-d10","lab-tclow-dct-d16","lab-critic-prog-p16-l15-f19","lab-critic-prog-p16-l15-f19-cover","lab-tchigh-s103-n10x7","lab-tchigh-s149-n12x8-blobs","lab-tchigh-f265-n12x8","lab-tchigh-pcm170-n10x7-q4","lab-priorart-lumagrid-4x3-attr","lab-priorart-lumagrid-8x6-180b"];
export const SHORT = (id) => id.replace("lab-", "").replace("priorart-", "pa-").replace("critic-prog-p16-l15-f19", "prog");
const P = JSON.parse(readFileSync(join(HERE, "payloads.json"), "utf8"));
export function method(id) {
	return { id, css: readFileSync(join(HERE, "css", id + ".css"), "utf8"), payloads: Object.fromEntries(P[id].payloads.map((p) => [p.name, p])) };
}
export const BLANK_GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const esc = (v) => String(v).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
/** Attribute text for a payload: placeholder attributes with `extraStyle` appended to the method's own style. */
export function attrs(payload, extraStyle = "", on = true) {
	const a = on ? { ...payload.attrs } : {};
	const own = a.style ? a.style + ";" : "";
	delete a.style;
	const rest = Object.entries(a).map(([k, v]) => `${k}="${esc(v)}"`).join(" ");
	const st = own + extraStyle;
	return `${rest}${st ? ` style="${esc(st)}"` : ""}`;
}
export function dataUrl(path, mime = "image/jpeg") {
	return `data:${mime};base64,${readFileSync(path).toString("base64")}`;
}
export async function launch() {
	const { chromium } = require("playwright");
	return chromium.launch();
}
export async function raw(png) {
	const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	return { data, w: info.width, h: info.height };
}
/** Diff two RGBA raw images inside a rect: mean abs (over RGB), max, share of differing pixels. */
export function diffRect(a, b, r) {
	let sum = 0, max = 0, n = 0, differ = 0;
	const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y), x1 = Math.min(a.w, r.x + r.w), y1 = Math.min(a.h, r.y + r.h);
	for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
		const i = (y * a.w + x) * 4;
		let d = 0;
		for (let c = 0; c < 3; c++) { const v = Math.abs(a.data[i + c] - b.data[i + c]); sum += v; if (v > d) d = v; }
		if (d > max) max = d;
		if (d > 0) differ++;
		n++;
	}
	return { mean: +(sum / (n * 3)).toFixed(3), max, differ, n, share: +(differ / n).toFixed(4) };
}
export async function crop(png, r, file) {
	const s = sharp(png).extract({ left: Math.round(r.x), top: Math.round(r.y), width: Math.round(r.w), height: Math.round(r.h) }).png();
	if (file) { await s.toFile(file); return file; }
	return s.toBuffer();
}
export { sharp };
