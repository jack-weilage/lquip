// Check 5: the 20-bit encoder (bench/lab/enc20/encoder.mjs).
//   bun enc20check.mjs  -> out-enc20.json, edge/*.png|jpg, enc20-edge-sheet.png
// A. stage 1 "exact exhaustive search": my own brute force over all 2^20 payloads, with a forward model written here
//    from the stylesheet (masks, hard-light compositing, oklab base), on 6 images.
// B. edge images through the method's own pipeline: integer in range? what does the shipped CSS paint?
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { BENCH_DIR, loadCorpus } from "../../../lib/harness.mjs";
import { createEncoder } from "../../enc20/encoder.mjs";
import { chromium, GIF } from "./lib.mjs";

const GW = 18;
const GH = 12;
const P = GW * GH;
// ---- my forward model on the analysis grid, from src/css/lqip-decoder.css ---------------------------------
const STOPS = [[0, 1], [0.1, 0.98], [0.2, 0.92], [0.3, 0.82], [0.4, 0.68], [0.6, 0.32], [0.7, 0.18], [0.8, 0.08], [0.9, 0.02], [1, 0]];
function alpha(t) {
	if (t >= 1) return 0;
	for (let i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) return STOPS[i - 1][1] + ((STOPS[i][1] - STOPS[i - 1][1]) * (t - STOPS[i - 1][0])) / (STOPS[i][0] - STOPS[i - 1][0]);
	return 0;
}
const CX = [0.1667, 0.5, 0.8333];
const CY = [0.25, 0.75];
const MASK = [];
for (let i = 0; i < 6; i++) {
	const m = new Float64Array(P);
	for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
		let s = 0;
		for (const sy of [0.25, 0.75]) for (const sx of [0.25, 0.75]) s += alpha(Math.hypot(((x + sx) / GW - CX[i % 3]) / 0.5, ((y + sy) / GH - CY[Math.floor(i / 3)]) / 0.75));
		m[y * GW + x] = s / 4;
	}
	MASK.push(m);
}
const lin2s = (v) => (v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v);
const s2lin = (v) => (v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
const clip = (v) => Math.min(1, Math.max(0, v));
function oklab2srgb(L, a, b) {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [clip(lin2s(clip(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s))), clip(lin2s(clip(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s))), clip(lin2s(clip(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)))];
}
// base colour of the low 8 bits: oklab(ll/3*.6+.2  aaa/8*.7-.35  (bbb+1)/8*.7-.35)
const BASE = [];
for (let code = 0; code < 256; code++) BASE.push(oklab2srgb(((code >> 6) / 3) * 0.6 + 0.2, (((code >> 3) & 7) / 8) * 0.7 - 0.35, (((code & 7) + 1) / 8) * 0.7 - 0.35));
/** M, N of a 12-bit cell configuration: out = M*base + N. Bottom layer (cf) first, each hard-light over the stack. */
function fieldsOf(c, M, N) {
	M.fill(1);
	N.fill(0);
	for (let layer = 5; layer >= 0; layer--) {
		const g = (((c >> (10 - 2 * layer)) & 3) / 3) * 0.6 + 0.2; // hsl lightness of the grey
		// hard-light: g <= .5 -> 2*g*B ; else B + (2g-1) - B*(2g-1)
		const mul = g <= 0.5 ? 2 * g : 2 - 2 * g;
		const add = g <= 0.5 ? 0 : 2 * g - 1;
		const a = MASK[layer];
		for (let p = 0; p < P; p++) { M[p] = (1 - a[p]) * M[p] + a[p] * mul * M[p]; N[p] = (1 - a[p]) * N[p] + a[p] * (mul * N[p] + add); }
	}
}
/** Area-average of raw RGBA onto the grid (alpha-weighted). */
function resample(data, w, h, ch) {
	const r = new Float64Array(P), g = new Float64Array(P), b = new Float64Array(P), wt = new Float64Array(P);
	for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
		const x0 = (gx * w) / GW, x1 = ((gx + 1) * w) / GW, y0 = (gy * h) / GH, y1 = ((gy + 1) * h) / GH;
		let sr = 0, sg = 0, sb = 0, sw = 0;
		for (let y = Math.floor(y0); y < Math.min(h, Math.ceil(y1)); y++) for (let x = Math.floor(x0); x < Math.min(w, Math.ceil(x1)); x++) {
			const ov = (Math.min(x1, x + 1) - Math.max(x0, x)) * (Math.min(y1, y + 1) - Math.max(y0, y));
			if (ov <= 0) continue;
			const i = (y * w + x) * ch;
			const a = (ch === 4 || ch === 2 ? data[i + ch - 1] / 255 : 1) * ov;
			const grey = ch < 3;
			sr += a * data[i]; sg += a * data[grey ? i : i + 1]; sb += a * data[grey ? i : i + 2]; sw += a;
		}
		const p = gy * GW + gx;
		const area = (x1 - x0) * (y1 - y0);
		if (sw > 1e-9) { r[p] = sr / sw / 255; g[p] = sg / sw / 255; b[p] = sb / sw / 255; }
		wt[p] = sw / area;
	}
	return { r, g, b, wt };
}
const LUT = new Float64Array(65537);
for (let i = 0; i <= 65536; i++) LUT[i] = s2lin(i / 65536);
function toLab(r, g, b, out, o) {
	const lr = LUT[(clip(r) * 65536 + 0.5) | 0], lg = LUT[(clip(g) * 65536 + 0.5) | 0], lb = LUT[(clip(b) * 65536 + 0.5) | 0];
	const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb), m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb), s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
	out[o] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
	out[o + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
	out[o + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
}
/** Brute force over all 2^20 payloads. Returns the stage-1 energies (Y'CbCr least squares, chroma weight wc) and,
 *  if wantDE, the mean Oklab distance x100 of every payload on the same grid. */
function brute(t, wc = 0.5, wantDE = true) {
	const tY = new Float64Array(P), tCb = new Float64Array(P), tCr = new Float64Array(P), tLab = new Float64Array(P * 3);
	let wsum = 0;
	for (let p = 0; p < P; p++) { tY[p] = 0.299 * t.r[p] + 0.587 * t.g[p] + 0.114 * t.b[p]; tCb[p] = t.b[p] - tY[p]; tCr[p] = t.r[p] - tY[p]; toLab(t.r[p], t.g[p], t.b[p], tLab, p * 3); wsum += t.wt[p]; }
	const E = new Float64Array(2 ** 20);
	const DE = wantDE ? new Float32Array(2 ** 20) : null;
	const M = new Float64Array(P), N = new Float64Array(P), lab = new Float64Array(3);
	for (let c = 0; c < 4096; c++) {
		fieldsOf(c, M, N);
		for (let code = 0; code < 256; code++) {
			const [br, bg, bb] = BASE[code];
			let e = 0;
			let d = 0;
			for (let p = 0; p < P; p++) {
				const R = M[p] * br + N[p], G = M[p] * bg + N[p], B = M[p] * bb + N[p];
				const Y = 0.299 * R + 0.587 * G + 0.114 * B;
				const dy = Y - tY[p], dcb = B - Y - tCb[p], dcr = R - Y - tCr[p];
				e += t.wt[p] * (dy * dy + wc * (dcb * dcb + dcr * dcr));
				if (wantDE) { toLab(R, G, B, lab, 0); d += t.wt[p] * Math.hypot(lab[0] - tLab[p * 3], lab[1] - tLab[p * 3 + 1], lab[2] - tLab[p * 3 + 2]); }
			}
			E[(c << 8) | code] = e;
			if (wantDE) DE[(c << 8) | code] = (d / wsum) * 100;
		}
	}
	return { E, DE };
}
const argmin = (a) => { let k = 0; for (let i = 1; i < a.length; i++) if (a[i] < a[k]) k = i; return k; };
const rankOf = (a, i) => { let n = 0; for (let j = 0; j < a.length; j++) if (a[j] < a[i]) n++; return n + 1; };
async function small(input) {
	const { data, info } = await sharp(input, { autoOrient: true }).resize({ width: 64, height: 64, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	return { data, width: info.width, height: info.height, channels: info.channels, info };
}

const stage1 = createEncoder({ refine: 0 });
const full = createEncoder({});
const report = { A: [], B: [] };

// ---- A: six real images --------------------------------------------------------------------------------
const picks = [...(await loadCorpus(["kodim05", "kodim19", "p-wide-3"], "corpus")), ...(await loadCorpus(null, "holdout")).filter((_, i) => i === 3 || i === 21 || i === 40)];
console.log("A. stage 1 against my brute force over 2^20 payloads");
for (const img of picks) {
	const s = await small(img.path);
	const t0 = performance.now();
	const t = resample(s.data, s.width, s.height, s.channels);
	const tr = stage1.resample(s.data, s.width, s.height, s.channels);
	let resDiff = 0;
	for (let p = 0; p < P; p++) resDiff = Math.max(resDiff, Math.abs(t.r[p] - tr.r[p]), Math.abs(t.g[p] - tr.g[p]), Math.abs(t.b[p] - tr.b[p]));
	const { E, DE } = brute(t);
	const bf = argmin(E);
	const s1 = stage1.encode(s.data, s.width, s.height, s.channels) + 2 ** 19;
	const fu = full.encode(s.data, s.width, s.height, s.channels) + 2 ** 19;
	const bestDE = argmin(DE);
	const row = { image: img.name, resampleMaxDiff: resDiff, bruteArg: bf - 2 ** 19, stage1: s1 - 2 ** 19, same: bf === s1, energyBrute: E[bf], energyStage1: E[s1], stage1Rank: rankOf(E, s1), defaultEncoder: fu - 2 ** 19, dE_default: DE[fu], dE_stage1: DE[s1], dE_bestPossible: DE[bestDE], bestDEPayload: bestDE - 2 ** 19, defaultRankByDE: rankOf(DE, fu), seconds: (performance.now() - t0) / 1000 };
	report.A.push(row);
	console.log(`  ${img.name.padEnd(12)} brute ${row.bruteArg} stage1 ${row.stage1} ${row.same ? "SAME" : `DIFFERENT (stage-1 payload ranks ${row.stage1Rank} of 1048576, energy ${row.energyStage1} vs ${row.energyBrute})`} | resample max diff ${resDiff.toExponential(1)} | grid dE: stage1 ${row.dE_stage1.toFixed(3)}, default encoder ${row.dE_default.toFixed(3)} (payload ${row.defaultEncoder}, rank ${row.defaultRankByDE}), best of 2^20 ${row.dE_bestPossible.toFixed(3)} (payload ${row.bestDEPayload}) | ${row.seconds.toFixed(1)} s`);
}

// ---- B: edge images ----------------------------------------------------------------------------------------
const EDGE = join(BENCH_DIR, "lab", "verify", "fuzz", "edge");
mkdirSync(EDGE, { recursive: true });
const flat = (w, h, rgb, ch = 3) => sharp({ create: { width: w, height: h, channels: ch, background: ch === 4 ? { r: rgb[0], g: rgb[1], b: rgb[2], alpha: rgb[3] } : { r: rgb[0], g: rgb[1], b: rgb[2] } } });
const kodim = (await loadCorpus(["kodim23"], "corpus"))[0].path;
const files = [];
const save = async (name, pipeline) => { const path = join(EDGE, name); await pipeline.toFile(path); files.push({ name, path }); };
await save("flat-black.png", flat(96, 64, [0, 0, 0]).png());
await save("flat-white.png", flat(96, 64, [255, 255, 255]).png());
await save("flat-grey.png", flat(96, 64, [128, 128, 128]).png());
for (const [n, c] of [["red", [255, 0, 0]], ["green", [0, 255, 0]], ["blue", [0, 0, 255]], ["cyan", [0, 255, 255]], ["magenta", [255, 0, 255]], ["yellow", [255, 255, 0]]]) await save(`flat-${n}.png`, flat(96, 64, c).png());
await save("1x1-orange.png", flat(1, 1, [255, 128, 0]).png());
await save("3000x10.png", sharp(kodim).resize(3000, 10, { fit: "fill" }).png());
await save("10x3000.png", sharp(kodim).resize(10, 3000, { fit: "fill" }).png());
{
	// alpha: left half transparent, right half the photo
	const { data, info } = await sharp(kodim).resize(192, 128, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width / 2; x++) data[(y * info.width + x) * 4 + 3] = 0;
	await save("alpha-half.png", sharp(data, { raw: info }).png());
	const d2 = Buffer.from(data);
	for (let i = 3; i < d2.length; i += 4) d2[i] = 0;
	await save("alpha-all-transparent.png", sharp(d2, { raw: info }).png());
	const d3 = Buffer.from(data);
	for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) d3[(y * info.width + x) * 4 + 3] = Math.round((255 * x) / (info.width - 1));
	await save("alpha-gradient.png", sharp(d3, { raw: info }).png());
}
await save("rgb16.png", sharp(kodim).resize(192, 128, { fit: "fill" }).toColourspace("rgb16").png({ compressionLevel: 6 }));
await save("grey16.png", sharp(kodim).resize(192, 128, { fit: "fill" }).toColourspace("grey16").png());
await save("grey.jpg", sharp(kodim).resize(192, 128, { fit: "fill" }).greyscale().jpeg());
await save("cmyk.jpg", sharp(kodim).resize(192, 128, { fit: "fill" }).toColourspace("cmyk").jpeg());
await save("rgb-reference.jpg", sharp(kodim).resize(192, 128, { fit: "fill" }).jpeg());
await save("rotated-exif6.jpg", sharp(kodim).resize(192, 128, { fit: "fill" }).withMetadata({ orientation: 6 }).jpeg());
await save("p3.png", sharp(kodim).resize(192, 128, { fit: "fill" }).withIccProfile("p3").png());

const methods = {};
for (const w of ["cast", "fn", "attr"]) methods[w] = await import(`../../../methods/lab-enc20-${w}.mjs`);
const browser = await chromium.launch();
console.log("\nB. edge images");
const cells = [];
for (const f of files) {
	const meta = await sharp(f.path).metadata();
	const row = { file: f.name, format: meta.format, space: meta.space, depth: meta.depth, channels: meta.channels, hasAlpha: meta.hasAlpha, width: meta.width, height: meta.height };
	let enc;
	try {
		enc = await methods.cast.encode(f.path, { sharp });
		const fn = await methods.fn.encode(f.path, { sharp });
		const at = await methods.attr.encode(f.path, { sharp });
		const v = Number(enc.style.replace("--lqip:", ""));
		row.payload = v;
		row.integerInRange = Number.isInteger(v) && v >= -(2 ** 19) && v <= 2 ** 19 - 1;
		row.sameAcrossCarriers = fn.style === enc.style && at.attrs.l === String(v);
		const s = await small(f.path);
		row.raw = { width: s.width, height: s.height, channels: s.channels, bytes: s.data.length, expectedBytes: s.width * s.height * s.channels };
		// how good is the pick under my model? (source as browsers show it: sRGB, alpha-weighted)
		const ref = await sharp(f.path, { autoOrient: true }).resize({ width: 64, height: 64, fit: "inside", withoutEnlargement: true }).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
		const t = resample(ref.data, ref.info.width, ref.info.height, ref.info.channels);
		const visible = t.wt.some((w) => w > 1e-6);
		if (visible) {
			const { DE } = brute(t);
			const best = argmin(DE);
			row.dE_grid_encoder = DE[v + 2 ** 19];
			row.dE_grid_best = DE[best];
			row.bestPayload = best - 2 ** 19;
			row.rankByDE = rankOf(DE, v + 2 ** 19);
		}
	} catch (err) {
		row.error = String(err.message ?? err).slice(0, 200);
	}
	report.B.push(row);
	cells.push({ f, row, meta });
}
// render with the three stylesheets
const CW = 200;
for (const which of ["cast", "fn", "attr"]) {
	const page = await browser.newPage({ viewport: { width: CW * 6, height: Math.ceil(cells.length / 6) * 140 }, deviceScaleFactor: 1 });
	const html = cells.map(({ row, meta }, i) => {
		if (row.payload == null) return "";
		const rot = meta.orientation >= 5;
		const [iw, ih] = rot ? [meta.height, meta.width] : [meta.width, meta.height];
		const sc = 128 / Math.max(iw, ih);
		const w = Math.max(1, Math.round(iw * sc)), h = Math.max(1, Math.round(ih * sc));
		row.box = [w, h];
		const pos = `position:absolute;left:${(i % 6) * CW}px;top:${Math.floor(i / 6) * 140}px;width:${w}px;height:${h}px`;
		return which === "attr" ? `<img l="${row.payload}" style="${pos}" src="${GIF}">` : `<img style="--lqip:${row.payload};${pos}" src="${GIF}">`;
	}).join("");
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${methods[which].css}</style>${html}`);
	const png = await page.screenshot({ type: "png" });
	if (which === "cast") writeFileSync(join(EDGE, "..", "enc20-edge-sheet.png"), png);
	const shot = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	for (let i = 0; i < cells.length; i++) {
		const row = cells[i].row;
		if (row.payload == null) continue;
		const [w, h] = row.box;
		const mean = [0, 0, 0];
		const lo = [255, 255, 255], hi = [0, 0, 0];
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { const q = shot.data[((Math.floor(i / 6) * 140 + y) * shot.info.width + (i % 6) * CW + x) * 3 + c]; mean[c] += q / (w * h); if (q < lo[c]) lo[c] = q; if (q > hi[c]) hi[c] = q; }
		row[`render_${which}`] = { mean: mean.map((v) => Math.round(v)), min: lo, max: hi };
	}
	await page.close();
}
await browser.close();
for (const { f, row } of cells) {
	// source mean colour as a browser shows it (sRGB, over white where transparent)
	const src = await sharp(f.path, { autoOrient: true }).toColourspace("srgb").flatten({ background: "#fff" }).resize(32, 32, { fit: "fill" }).removeAlpha().raw().toBuffer();
	const m = [0, 0, 0];
	for (let i = 0; i < src.length; i++) m[i % 3] += src[i] / (src.length / 3);
	row.sourceMeanOverWhite = m.map((v) => Math.round(v));
	const same = row.render_cast && JSON.stringify(row.render_cast) === JSON.stringify(row.render_fn) && JSON.stringify(row.render_cast.mean) === JSON.stringify(row.render_attr.mean);
	console.log(`  ${f.name.padEnd(26)} ${`${row.format}/${row.space}/${row.depth}/${row.channels}ch`.padEnd(22)} raw ${row.raw ? `${row.raw.width}x${row.raw.height}x${row.raw.channels}${row.raw.bytes !== row.raw.expectedBytes ? ` BYTES ${row.raw.bytes}!=${row.raw.expectedBytes}` : ""}` : "-"} payload ${row.error ? `ERROR ${row.error}` : `${row.payload} ${row.integerInRange ? "ok" : "OUT OF RANGE"}`} | source mean ${row.sourceMeanOverWhite} render mean ${row.render_cast?.mean} (min ${row.render_cast?.min} max ${row.render_cast?.max})${same ? "" : " [stylesheets differ]"} | grid dE ${row.dE_grid_encoder?.toFixed(2)} vs best possible ${row.dE_grid_best?.toFixed(2)} (rank ${row.rankByDE})`);
}
writeFileSync(new URL("./out-enc20.json", import.meta.url), JSON.stringify(report, null, 1));
