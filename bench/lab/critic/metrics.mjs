// Independent quality measures, computed from the renders the harness already saved (bench/out/<id>/renders/*.png).
//
//   bun bench/lab/critic/metrics.mjs [method-id ...] [--corpus holdout] [--json file] [--per-image]
//
// The headline dE/ssim are luma-dominated and taken at 32 px. These add:
//   chroma   mean Oklab (a,b) distance x100 at 16 px long side: colour only, lightness ignored
//   cast     Oklab (a,b) distance x100 between the image-mean colours: global hue cast
//   sat      total chroma of the placeholders / total chroma of the sources at 16 px (1 = as colourful as the source)
//   msssim   3-scale luma SSIM (64, 32, 16 px; 7x7 windows; weights .3/.3/.4): structure beyond the 32 px headline
//   gmsd     gradient-magnitude similarity deviation at 64 px (Prewitt, luma; lower is better): edge placement
//   trans    "pop" when the real image replaces the placeholder: mean |dL| x100 (Oklab L) at 64 px against the source
//            blurred with sigma = 2% of the long side
//   spur     spurious structure: mean excess of the placeholder's luma gradient over the (3x3-dilated) source
//            gradient at 96 px, x100 of the 0..255 range/px. Blob rims, mosaic edges and banding raise it; a correct
//            blur of the source scores ~0
//   p90      90th percentile over images of the harness dE (bad-case behaviour)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const HERE = dirname(fileURLToPath(import.meta.url));
const BENCH = join(HERE, "..", "..");
const OUT = join(BENCH, "out");

function lin(v) { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }
function oklab(r, g, b) {
	const lr = lin(r), lg = lin(g), lb = lin(b);
	const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
	const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
	const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
	return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
async function raw(input, w, h, blur) {
	let p = sharp(input).removeAlpha().toColourspace("srgb").resize({ width: w, height: h, fit: "fill" });
	if (blur) p = p.blur(blur);
	return p.raw().toBuffer();
}
const size = (W, H, long) => { const s = long / Math.max(W, H); return [Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s))]; };
const luma = (d) => { const o = new Float64Array(d.length / 3); for (let i = 0; i < o.length; i++) o[i] = 0.299 * d[3 * i] + 0.587 * d[3 * i + 1] + 0.114 * d[3 * i + 2]; return o; };

function ssimParts(x, y, w, h, win = 7) {
	// returns mean SSIM and mean contrast-structure term
	const c1 = (0.01 * 255) ** 2, c2 = (0.03 * 255) ** 2;
	let full = 0, cs = 0, n = 0;
	const s = Math.min(win, w, h);
	for (let top = 0; top + s <= h; top++) for (let left = 0; left + s <= w; left++) {
		let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
		for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) { const i = (top + dy) * w + left + dx; sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; syy += y[i] * y[i]; sxy += x[i] * y[i]; }
		const N = s * s, mx = sx / N, my = sy / N, vx = sxx / N - mx * mx, vy = syy / N - my * my, cov = sxy / N - mx * my;
		const csv = (2 * cov + c2) / (vx + vy + c2);
		cs += csv; full += ((2 * mx * my + c1) / (mx * mx + my * my + c1)) * csv; n++;
	}
	return [full / n, cs / n];
}
function gradMag(y, w, h) {
	const g = new Float64Array(w * h);
	for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
		const k = j * w + i;
		const gx = (y[k - w + 1] + y[k + 1] + y[k + w + 1] - y[k - w - 1] - y[k - 1] - y[k + w - 1]) / 3;
		const gy = (y[k + w - 1] + y[k + w] + y[k + w + 1] - y[k - w - 1] - y[k - w] - y[k - w + 1]) / 3;
		g[k] = Math.hypot(gx, gy);
	}
	return g;
}

export async function measure(srcPath, renderPath) {
	const meta = await sharp(srcPath).metadata();
	const W = meta.width, H = meta.height;
	const [w16, h16] = size(W, H, 16), [w32, h32] = size(W, H, 32), [w64, h64] = size(W, H, 64), [w96, h96] = size(W, H, 96);
	const [s16, r16, s32, r32, s64, r64, b64, s96, r96] = await Promise.all([raw(srcPath, w16, h16), raw(renderPath, w16, h16), raw(srcPath, w32, h32), raw(renderPath, w32, h32), raw(srcPath, w64, h64), raw(renderPath, w64, h64), raw(srcPath, w64, h64, 64 * 0.02), raw(srcPath, w96, h96), raw(renderPath, w96, h96)]);
	// chroma, cast, saturation at 16 px
	let chroma = 0, cs = 0, cr = 0;
	const ms = [0, 0], mr = [0, 0];
	const P = w16 * h16;
	for (let i = 0; i < P; i++) {
		const a = oklab(s16[3 * i], s16[3 * i + 1], s16[3 * i + 2]), b = oklab(r16[3 * i], r16[3 * i + 1], r16[3 * i + 2]);
		chroma += Math.hypot(a[1] - b[1], a[2] - b[2]);
		cs += Math.hypot(a[1], a[2]); cr += Math.hypot(b[1], b[2]);
		ms[0] += a[1]; ms[1] += a[2]; mr[0] += b[1]; mr[1] += b[2];
	}
	// multi-scale ssim
	const [, cs64] = ssimParts(luma(s64), luma(r64), w64, h64);
	const [, cs32] = ssimParts(luma(s32), luma(r32), w32, h32);
	const [full16] = ssimParts(luma(s16), luma(r16), w16, h16);
	const msssim = Math.max(0, cs64) ** 0.3 * Math.max(0, cs32) ** 0.3 * Math.max(0, full16) ** 0.4;
	// gmsd at 64
	const gs = gradMag(luma(s64), w64, h64), gr = gradMag(luma(r64), w64, h64);
	const c = 170;
	let sum = 0, sum2 = 0, n = 0;
	for (let j = 1; j < h64 - 1; j++) for (let i = 1; i < w64 - 1; i++) { const k = j * w64 + i; const v = (2 * gs[k] * gr[k] + c) / (gs[k] * gs[k] + gr[k] * gr[k] + c); sum += v; sum2 += v * v; n++; }
	const gmsd = Math.sqrt(Math.max(0, sum2 / n - (sum / n) ** 2));
	// transition: |dL| against the lightly blurred source at 64
	let trans = 0;
	for (let i = 0; i < w64 * h64; i++) trans += Math.abs(oklab(b64[3 * i], b64[3 * i + 1], b64[3 * i + 2])[0] - oklab(r64[3 * i], r64[3 * i + 1], r64[3 * i + 2])[0]);
	// spurious gradient at 96
	const g1 = gradMag(luma(s96), w96, h96), g2 = gradMag(luma(r96), w96, h96);
	let spur = 0, m = 0;
	for (let j = 2; j < h96 - 2; j++) for (let i = 2; i < w96 - 2; i++) {
		let mx = 0;
		for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) mx = Math.max(mx, g1[(j + dy) * w96 + i + dx]);
		spur += Math.max(0, g2[j * w96 + i] - mx); m++;
	}
	return { chroma: (chroma / P) * 100, cast: Math.hypot(ms[0] - mr[0], ms[1] - mr[1]) / P * 100, satSrc: cs / P * 100, satOut: cr / P * 100, msssim, gmsd, trans: (trans / (w64 * h64)) * 100, spur: (spur / m) / 255 * 100 * 10 };
}

const cacheFile = (id, corpus) => join(HERE, "cache", `metrics-${id}-${corpus}.json`);
export async function measureMethod(id, corpus = "corpus", { fresh = false } = {}) {
	const resFile = join(OUT, id, corpus === "corpus" ? "results.json" : `results.${corpus}.json`);
	if (!existsSync(resFile)) return null;
	const res = JSON.parse(readFileSync(resFile, "utf8"));
	const stamp = JSON.stringify(res.perImage.map((p) => [p.name, p.dE]));
	const cf = cacheFile(id, corpus);
	if (!fresh && existsSync(cf)) { const c = JSON.parse(readFileSync(cf, "utf8")); if (c.stamp === stamp) return c.out; }
	const dir = join(BENCH, "images", corpus);
	const per = [];
	for (const p of res.perImage) {
		const src = [".jpg", ".png", ".jpeg", ".webp"].map((e) => join(dir, p.name + e)).find(existsSync);
		const m = await measure(src, join(OUT, id, "renders", `${p.name}.png`));
		per.push({ name: p.name, dE: p.dE, ssim: p.ssim, dEBlur: p.dEBlur, ...m });
	}
	const mean = (k) => per.reduce((a, r) => a + r[k], 0) / per.length;
	const sorted = per.map((r) => r.dE).sort((a, b) => a - b);
	const out = { id, corpus, n: per.length, element: res.element, bytes: res.aggregate.bytesMean, agg: { dE: mean("dE"), ssim: mean("ssim"), dEBlur: mean("dEBlur"), chroma: mean("chroma"), cast: mean("cast"), sat: mean("satOut") / mean("satSrc"), msssim: mean("msssim"), gmsd: mean("gmsd"), trans: mean("trans"), spur: mean("spur"), p90: sorted[Math.floor(0.9 * (sorted.length - 1))] }, per };
	writeFileSync(cf, JSON.stringify({ stamp, out }));
	return out;
}

export const DEFAULT_IDS = [
	"baseline", "lab-enc20-l1", "lab-enc20-tweak-combo",
	"lab-carriers-lin4", "lab-priorart-frzi3", "lab-priorart-gaubee-auto", "lab-carriers-blob4x3",
	"lab-tclow-sep-d6", "lab-tclow-dct-d8", "lab-tclow-dct-d10", "lab-tclow-dct-d16", "lab-tclow-pca-d15",
	"lab-priorart-lumagrid-4x3-attr", "lab-priorart-lumagrid-6x4-84b", "lab-priorart-lumagrid-8x6-107b", "lab-priorart-lumagrid-8x6-180b", "lab-priorart-lumagrid-12x8-227b",
	"lab-font2-n6", "lab-font2-n12", "lab-font2-n24", "lab-font2-n48", "lab-font2-n96", "lab-wildcards-fontvq-3x2-n24",
	"lab-priorart-ref-datauri-webp-8", "lab-priorart-ref-datauri-webp-16",
	"oracle-grid-4x3", "oracle-grid-6x4", "oracle-grid-8x6", "oracle-grid-12x8", "oracle-blur-6",
];

if (import.meta.main) {
	const args = process.argv.slice(2);
	const opt = (name) => { const i = args.indexOf(`--${name}`); return i === -1 ? undefined : args[i + 1]; };
	const valueFlags = new Set(["corpus", "json"]);
	const ids = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && valueFlags.has(args[i - 1].slice(2)) && args[i - 1].startsWith("--")));
	const corpus = opt("corpus") ?? "corpus";
	const rows = [];
	for (const id of ids.length ? ids : DEFAULT_IDS) {
		const r = await measureMethod(id, corpus, { fresh: args.includes("--fresh") });
		if (!r) { console.error(`(no ${corpus} results for ${id})`); continue; }
		rows.push(r);
	}
	const cols = [["dE", 2, 1], ["ssim", 3, -1], ["dEBlur", 2, 1], ["chroma", 2, 1], ["cast", 2, 1], ["sat", 2, 0], ["msssim", 3, -1], ["gmsd", 3, 1], ["trans", 2, 1], ["spur", 2, 1], ["p90", 2, 1]];
	// rank of each method on each metric (1 = best)
	const rank = {};
	for (const [k, , dir] of cols) {
		if (!dir) continue;
		const order = [...rows].sort((a, b) => dir * (a.agg[k] - b.agg[k]));
		order.forEach((r, i) => { (rank[r.id] ??= {})[k] = i + 1; });
	}
	console.log(`${corpus}: ${rows[0]?.n} images. value(rank); lower is better except ssim, msssim (higher) and sat (1 = source)`);
	console.log(`${"method".padEnd(34)} ${"B/img".padStart(6)} ${cols.map(([k]) => k.padStart(k === "sat" ? 5 : 10)).join(" ")}`);
	for (const r of rows) console.log(`${r.id.padEnd(34)} ${r.bytes.toFixed(1).padStart(6)} ${cols.map(([k, d, dir]) => (dir ? `${r.agg[k].toFixed(d)}(${rank[r.id][k]})` : r.agg[k].toFixed(d)).padStart(k === "sat" ? 5 : 10)).join(" ")}`);
	if (args.includes("--per-image")) for (const r of rows) for (const p of r.per) console.log(`  ${r.id} ${p.name.padEnd(14)} dE ${p.dE.toFixed(2)} chroma ${p.chroma.toFixed(2)} cast ${p.cast.toFixed(2)} sat ${(p.satOut / Math.max(1e-9, p.satSrc)).toFixed(2)} trans ${p.trans.toFixed(2)} spur ${p.spur.toFixed(2)}`);
	if (opt("json")) writeFileSync(opt("json"), JSON.stringify(rows.map(({ per, ...r }) => r), null, "\t"));
}
