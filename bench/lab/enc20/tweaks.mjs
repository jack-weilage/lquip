// Format-compatible decoder tweaks: same 20-bit layout (six 2-bit cells + L2 a3 b3), different
// constants in the stylesheet. They change pixels, so they are NOT drop-in; each is scored with its
// own optimal encoder (stage 1 of encoder.mjs re-targeted at the tweaked decoder).
import { createEncoder, SHIPPED } from "./encoder.mjs";
import { oklabToSrgb } from "./model.mjs";

const range = (n, start, step) => Array.from({ length: n }, (_, i) => +(start + i * step).toFixed(6));
/** Builds a decoder config; a/b tables keep neutral at index 4 / 3 like the shipped ones. */
export function tweak({ stops, radius = 1, rx, ry, greys, abStep, L, mode, deltas } = {}) {
	const cfg = { ...SHIPPED, mode: "hard-light", deltas: null };
	if (stops) cfg.stops = stops;
	cfg.rx = rx ?? 0.5 * radius;
	cfg.ry = ry ?? 0.75 * radius;
	if (greys) cfg.greys = greys;
	if (abStep) {
		cfg.a = range(8, -4 * abStep, abStep);
		cfg.b = range(8, -3 * abStep, abStep);
	}
	if (L) cfg.L = range(4, L[0], (L[1] - L[0]) / 3);
	if (mode) cfg.mode = mode;
	if (deltas) cfg.deltas = deltas;
	return cfg;
}

// Blob alpha profiles against normalised radius.
export const PROFILES = {
	shipped: SHIPPED.stops,
	cone: [[0, 1], [1, 0]],
	// smoothstep sampled every 10% (the shipped stops are two parabolas, close to this)
	smooth: range(11, 0, 0.1).map((t) => [t, +(1 - t * t * (3 - 2 * t)).toFixed(4)]),
	// Gaussian with sigma = 0.4 radius, shifted and scaled to reach exactly 0 at the edge
	gauss: range(11, 0, 0.1).map((t) => [t, +((Math.exp(-(t * t) / 0.32) - Math.exp(-1 / 0.32)) / (1 - Math.exp(-1 / 0.32))).toFixed(4)]),
	// raised cosine
	cosine: range(11, 0, 0.1).map((t) => [t, +(0.5 + 0.5 * Math.cos(Math.PI * t)).toFixed(4)]),
	// quadratic falloff (1-t^2): flatter top, steeper edge
	quad: range(11, 0, 0.1).map((t) => [t, +(1 - t * t).toFixed(4)]),
	// (1-t)^2: peaky
	peak: range(11, 0, 0.1).map((t) => [t, +((1 - t) ** 2).toFixed(4)]),
};
export const scaleAlpha = (stops, peak) => stops.map(([t, a]) => [t, +(a * peak).toFixed(4)]);

// ---------------------------------------------------------------------------------------------
// CSS for a tweaked decoder (style carrier, typed @function form).

const num = (v) => String(+(+v).toFixed(5)).replace(/^(-?)0\./, "$1.");
const pct = (v) => `${num(v * 100)}%`;
const signed = (v) => (v < 0 ? `- ${num(-v)}` : `+ ${num(v)}`);
/** value = table[q] for q in 0..3 as a calc() body in the number q (piecewise linear). */
function lookup4(table, q) {
	const [t0, t1, t2, t3] = table;
	if (Math.abs(t1 - t0 - (t2 - t1)) < 1e-9 && Math.abs(t2 - t1 - (t3 - t2)) < 1e-9) return `${q}*${num(t1 - t0)} ${signed(t0)}`;
	return `${num(t0)} ${signed(t1 - t0)}*min(${q},1) ${signed(t2 - t1)}*clamp(0,${q} - 1,1) ${signed(t3 - t2)}*max(${q} - 2,0)`;
}
export function tweakCss(cfg, selector = `[style*="--lqip:"]`, n = "(var(--lqip) + 524288)") {
	const positions = [];
	for (let i = 0; i < 6; i++) positions.push(`${num(cfg.cx[i % 3] * 100)}% ${num(cfg.cy[(i / 3) | 0] * 100)}%`);
	const layers = positions.map((p, i) => `--g(${18 - 2 * i},${p})`).join(",");
	const shape = `${pct(cfg.rx)} ${pct(cfg.ry)} at var(--p)`;
	const affine = (table, call) => `calc(${call}*${num(table[1] - table[0])} ${signed(table[0])})`;
	const L = affine(cfg.L, "--b(6)");
	const a = affine(cfg.a, "--b(3,8)");
	const b = affine(cfg.b, "--b(0,8)");
	const bit = `@function --b(--d,--m:4){result:mod(round(down,${n}/pow(2,var(--d))),var(--m))}`;
	const stop = (colour, [t, alpha], i, all) => {
		const position = i === 0 ? "" : i === all.length - 1 && t === 1 ? "" : ` ${num(t * 100)}%`;
		if (alpha === 0) return `#0000${position}`;
		return `${colour(alpha)}${position}`;
	};
	if (cfg.mode === "normal") {
		const colour = (alpha) => (alpha === 1 ? "var(--c)" : `rgb(from var(--c) r g b/${num(alpha)})`);
		return (
			bit +
			`@function --g(--d,--p,--q <number>:--b(var(--d)),--c <color>:oklab(calc(--b(6)*${num(cfg.L[1] - cfg.L[0])} ${signed(cfg.L[0])} + ${lookup4(cfg.deltas, "var(--q)")}) ${a} ${b})){result:radial-gradient(${shape},${cfg.stops.map((s, i, all) => stop(colour, s, i, all)).join(",")})}` +
			`${selector}{background:${layers},image(oklab(${L} ${a} ${b}))}`
		);
	}
	const colour = (alpha) => `color(srgb var(--v) var(--v) var(--v)${alpha === 1 ? "" : `/${num(alpha)}`})`;
	return (
		bit +
		`@function --g(--d,--p,--q <number>:--b(var(--d)),--v <number>:calc(${lookup4(cfg.greys, "var(--q)")})){result:radial-gradient(${shape},${cfg.stops.map((s, i, all) => stop(colour, s, i, all)).join(",")})}` +
		`${selector}{background:${layers},image(oklab(${L} ${a} ${b}));background-blend-mode:hard-light}`
	);
}

// ---------------------------------------------------------------------------------------------
// Encoders.

/**
 * Exhaustive least-squares encoder for the normal-blend tweak. With alpha-over, the picture is a
 * fixed weighted sum of the seven colours (six blobs + base), so for each base the error is a
 * quadratic form in the six cell colours; all 4^6 x 256 payloads are visited with partial sums.
 */
export function createNormalEncoder(cfg, { gridW = 18, gridH = 12, chromaWeight = 0.5 } = {}) {
	const helper = createEncoder({ gridW, gridH }, { ...cfg, greys: SHIPPED.greys });
	const { P, masks } = helper.tables;
	// Composite weights: layer 0 is on top.
	const W = [];
	const through = new Float64Array(P).fill(1);
	for (let i = 0; i < 6; i++) {
		const w = new Float64Array(P);
		for (let p = 0; p < P; p++) {
			w[p] = masks[i][p] * through[p];
			through[p] *= 1 - masks[i][p];
		}
		W.push(w);
	}
	W.push(Float64Array.from(through));
	const G = [];
	for (let i = 0; i < 7; i++) {
		G.push(new Float64Array(7));
		for (let j = 0; j < 7; j++) for (let p = 0; p < P; p++) G[i][j] += W[i][p] * W[j][p];
	}
	// Colours: [code][level 0..3 = blob, 4 = base] -> (Y', Cb, Cr)
	const ycc = (rgb) => {
		const y = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
		return [y, rgb[2] - y, rgb[0] - y];
	};
	const clampL = (v) => Math.min(1, Math.max(0, v));
	const colours = [];
	for (let code = 0; code < 256; code++) {
		const L = cfg.L[code >> 6];
		const a = cfg.a[(code >> 3) & 7];
		const b = cfg.b[code & 7];
		colours.push([...cfg.deltas.map((d) => ycc(oklabToSrgb(clampL(L + d), a, b))), ycc(oklabToSrgb(L, a, b))]);
	}
	const weights = [1, chromaWeight, chromaWeight];
	function encode(data, width, height, channels = 4) {
		const image = helper.resample(data, width, height, channels);
		const h = [];
		for (let i = 0; i < 7; i++) {
			h.push([0, 0, 0]);
			for (let p = 0; p < P; p++) {
				const y = 0.299 * image.r[p] + 0.587 * image.g[p] + 0.114 * image.b[p];
				h[i][0] += W[i][p] * y;
				h[i][1] += W[i][p] * (image.b[p] - y);
				h[i][2] += W[i][p] * (image.r[p] - y);
			}
		}
		let best = Infinity;
		let bestValue = 0;
		// cross[d][ch] = sum over already chosen j of G[d][j] * x_j
		const chosen = new Float64Array(7 * 3);
		for (let code = 0; code < 256; code++) {
			const col = colours[code];
			const base = col[4];
			let e0 = 0;
			for (let ch = 0; ch < 3; ch++) e0 += weights[ch] * (G[6][6] * base[ch] * base[ch] - 2 * h[6][ch] * base[ch]);
			const walk = (depth, config, energy) => {
				if (depth === 6) {
					if (energy < best) {
						best = energy;
						bestValue = (config << 8) | code;
					}
					return;
				}
				for (let q = 0; q < 4; q++) {
					const x = col[q];
					let e = energy;
					for (let ch = 0; ch < 3; ch++) {
						let cross = G[depth][6] * base[ch];
						for (let j = 0; j < depth; j++) cross += G[depth][j] * chosen[j * 3 + ch];
						e += weights[ch] * (G[depth][depth] * x[ch] * x[ch] - 2 * h[depth][ch] * x[ch] + 2 * x[ch] * cross);
						chosen[depth * 3 + ch] = x[ch];
					}
					walk(depth + 1, (config << 2) | q, e);
				}
			};
			walk(0, 0, e0);
		}
		return bestValue - 2 ** 19;
	}
	return { encode };
}

export function encoderFor(cfg, options = {}) {
	return cfg.mode === "normal" ? createNormalEncoder(cfg, options) : createEncoder(options, cfg);
}
