// Scores decoder tweaks in the real harness pipeline (Chromium render + harness metrics), each with
// its own optimal encoder. Results are cached in tweak-results.json keyed by the decoder config.
// Usage: bun bench/lab/enc20/tweak-exp.mjs <family> [--corpus holdout]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { loadCorpus } from "../../lib/harness.mjs";
import { evaluate, fmt, loadSmall } from "./exp.mjs";
import { encoderFor, PROFILES, scaleAlpha, tweak, tweakCss } from "./tweaks.mjs";

const greysAffine = (lo, hi) => [0, 1, 2, 3].map((i) => +(lo + ((hi - lo) * i) / 3).toFixed(4));
export const FAMILIES = {
	// 0. control: the shipped constants through the tweak pipeline (must match lab-enc20-s1)
	control: { shipped: {} },
	// 1. blob falloff: profile x radius scale
	falloff: Object.fromEntries(
		["shipped", "cone", "smooth", "gauss", "quad", "peak"].flatMap((profile) => [0.8, 1, 1.25, 1.5].map((radius) => [`${profile} r${radius}`, { stops: PROFILES[profile], radius }])),
	),
	falloff2: {
		"shipped rx.5 ry.5": { rx: 0.5, ry: 0.5 },
		"shipped rx.4 ry.6": { rx: 0.4, ry: 0.6 },
		"shipped rx.6 ry.9": { rx: 0.6, ry: 0.9 },
		"cone rx.6 ry.9": { stops: PROFILES.cone, rx: 0.6, ry: 0.9 },
		"cone rx.7 ry1.05": { stops: PROFILES.cone, rx: 0.7, ry: 1.05 },
		"quad rx.4 ry.6": { stops: PROFILES.quad, rx: 0.4, ry: 0.6 },
		"shipped peak.8": { stops: scaleAlpha(PROFILES.shipped, 0.8) },
		"shipped peak.6": { stops: scaleAlpha(PROFILES.shipped, 0.6) },
		"cone peak.8": { stops: scaleAlpha(PROFILES.cone, 0.8) },
	},
	// 2. cell greys
	greys: {
		"20-80 (shipped)": { greys: greysAffine(0.2, 0.8) },
		"25-75": { greys: greysAffine(0.25, 0.75) },
		"30-70": { greys: greysAffine(0.3, 0.7) },
		"35-65": { greys: greysAffine(0.35, 0.65) },
		"15-85": { greys: greysAffine(0.15, 0.85) },
		"20,35,50,65": { greys: [0.2, 0.35, 0.5, 0.65] },
		"35,50,65,80": { greys: [0.35, 0.5, 0.65, 0.8] },
		"20,40,50,70": { greys: [0.2, 0.4, 0.5, 0.7] },
		"30,50,60,80": { greys: [0.3, 0.5, 0.6, 0.8] },
		"25,50,62,75": { greys: [0.25, 0.5, 0.625, 0.75] },
		"25,38,50,75": { greys: [0.25, 0.375, 0.5, 0.75] },
		"30,40,50,70": { greys: [0.3, 0.4, 0.5, 0.7] },
		"30,50,60,70": { greys: [0.3, 0.5, 0.6, 0.7] },
		"25,50,60,75": { greys: [0.25, 0.5, 0.6, 0.75] },
	},
	// 3. a/b range (step of the 8-level tables; shipped 0.0875), and base lightness range
	ab: Object.fromEntries([0.0875, 0.07, 0.055, 0.045, 0.035, 0.028, 0.02].map((s) => [`ab step ${s}`, { abStep: s }])),
	L: {
		"L .2-.8 (shipped)": { L: [0.2, 0.8] },
		"L .25-.85": { L: [0.25, 0.85] },
		"L .3-.9": { L: [0.3, 0.9] },
		"L .3-.8": { L: [0.3, 0.8] },
		"L .25-.75": { L: [0.25, 0.75] },
		"L .35-.85": { L: [0.35, 0.85] },
	},
	// 4. normal blending, blob colour = base shifted in Oklab L
	normal: Object.fromEntries(
		[
			["shipped", 1, [-0.3, -0.1, 0.1, 0.3]],
			["shipped", 1, [-0.2, -0.07, 0.07, 0.2]],
			["shipped", 1, [-0.15, -0.05, 0.05, 0.15]],
			["shipped", 1, [-0.2, 0, 0.1, 0.25]],
			["shipped", 1, [-0.2, -0.1, 0, 0.15]],
			["cone", 1, [-0.2, -0.07, 0.07, 0.2]],
			["cone", 1.25, [-0.2, -0.07, 0.07, 0.2]],
			["shipped", 0.8, [-0.2, -0.07, 0.07, 0.2]],
			["shipped", 1.25, [-0.2, -0.07, 0.07, 0.2]],
			["quad", 0.8, [-0.2, -0.07, 0.07, 0.2]],
			["quad", 1, [-0.2, -0.07, 0.07, 0.2]],
			["shipped", 1, [-0.25, -0.08, 0.08, 0.25]],
		].map(([profile, radius, deltas]) => [`normal ${profile} r${radius} d${deltas.join(",")}`, { mode: "normal", stops: PROFILES[profile], radius, deltas }]),
	),
};

const CACHE = new URL("./tweak-results.json", import.meta.url);
export const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};

export async function scoreTweak(spec, images, smalls, corpus = "corpus", options = {}) {
	const cfg = tweak(spec);
	const key = JSON.stringify([corpus, cfg, options]);
	if (cache[key]) return cache[key];
	// Stage 1 only (the exact optimum of the Y'CbCr objective), so tweaks compare like for like with lab-enc20-s1.
	const encoder = encoderFor(cfg, { refine: 0, ...options });
	const payloads = smalls.map((s) => encoder.encode(s.data, s.width, s.height, s.channels));
	const css = tweakCss(cfg);
	const r = await evaluate(images, payloads, css);
	const out = { dE: r.dE, ssim: r.ssim, psnr: r.psnr, dEBlur: r.dEBlur, dL: r.dL, dC: r.dC, cast: r.cast, castMax: r.castMax, sat: r.sat, cssRaw: css.length };
	cache[key] = out;
	writeFileSync(CACHE, JSON.stringify(cache, null, "\t"));
	return out;
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const corpus = args.includes("--corpus") ? args[args.indexOf("--corpus") + 1] : "corpus";
	const family = args[0].startsWith("{") ? JSON.parse(args[0]) : FAMILIES[args[0]];
	const images = await loadCorpus(undefined, corpus);
	const smalls = [];
	for (const image of images) smalls.push(await loadSmall(image.path));
	for (const [name, spec] of Object.entries(family)) {
		const r = await scoreTweak(spec, images, smalls, corpus);
		console.log(`${name.padEnd(36)} ${fmt(r)}`);
	}
}
