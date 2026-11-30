// chroma lab generator = bench/lab/tclow/gen.mjs (copied, VERSION 3) + chroma-from-luma slope fields (cfg.cfl),
// an encoder objective with chroma / saturation terms (cfg.cl, cfg.sl) and an encoder-unaware decoder chroma gain
// (codec.decGain, model side only). Everything else is unchanged.
// tclow generator: config -> { decoder CSS, JS model of that decoder, analysis-by-synthesis encoder }.
//
//   import { build } from "./gen.mjs";
//   const codec = await build({ basis: "dct", digits: 8, nodes: [6, 5] });
//   codec.css                      decoder stylesheet
//   codec.render(payload, w, h)    JS model of what Chromium paints (gamma sRGB floats, interleaved)
//   codec.encodeLab(lab, w, h)     analysis by synthesis against codec.render -> { payload, idx, cost }
//   codec.encode(path, ctx)        harness-compatible encode() with an on-disk cache
//
// CLI:  bun bench/lab/tclow/gen.mjs <config-name> [--css]
// See README.md for the config fields and how the bit layout and matrices are derived.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync } from "node:zlib";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { encodeQuant, prepareImage } from "../../codec/lib.mjs";
import { D, basis, blobWeights, comboImage, cosSamples, dctImage, dot, hats, lsq, meanDist, num, oklabToSrgb, oklabToSrgbRaw, polyEval, polyFit, sig, trainCodec, trainRows, rgbToLabPlanar } from "../../tclow/lib.mjs";

const CACHE = join(dirname(fileURLToPath(import.meta.url)), "cache");
export const VERSION = 3; // bump to invalidate encode caches when the model changes

const DEFAULTS = {
	basis: "dct", // "dct" (separable cosines, tiny decoder) | "pca" (trained basis, one dense matrix) | "pcar" (PCA as a sparse rotation in front of the separable decoder)
	rotMin: 0.08, // pcar: PCA-vector entries below this are dropped
	renderer: "blobs", // "blobs" (nx×ny cone blobs) | "cross" (two crossed 1-D gradients, L = g(y) + f(x))
	nodes: [5, 4], // luma render nodes [nx, ny]; for "cross": [x stops, y stops]
	R: 2, // horizontal blob radius in cells: 2 hides the scallops along horizontal edges that 1.5 shows
	Ry: 1.5, // vertical blob radius in cells
	meanMin: [0.01, 0.004], // mean-image cosine terms [luma, chroma] below this are dropped unless the component is coded
	tile: true, // blobs: paint each blob in its own background tile (same pixels, far less raster work)
	digits: 8, // payload < 10^digits (and < 2^53). Alternatively bits: payload < 2^bits
	bits: null,
	pow2: false, // restrict level counts to powers of two (false = mixed radix, fills the decimal budget)
	gainLevels: 4, // per-image gain levels applied to every non-DC component
	chromaDc: [8, 8], // guaranteed level counts for the a and b DC (the chroma guard)
	chromaWeight: 2, // weight of chroma distortion in the allocation
	chromaPool: 2, // chroma candidates per channel besides the DC: DCT (u,v) with u,v < chromaPool / first PCA comps
	maxLevels: 32,
	dequant: "poly", // "poly": cubic in the index (exact up to 4 levels, constrained above) | "table": if() lookup | "uniform"
	polyDeg: 3,
	carrier: "attr", // "attr": l="N" read with attr(l type(*)) | "style": style="--l:N"
	attr: "l",
	crossBlend: "add", // cross renderer: "add" (difference chain, exact sum in sRGB) | "hard" (hard-light)
	refine: true, // exact-model coordinate descent after the linear-model encode
	refineStarts: 2, // how many of the per-gain linear solutions are refined on the exact model
	fallback: false, // also emit a flat-colour declaration (DC fields only) for engines without @function
	fixedLevels: null, // optional explicit level counts per pool entry (skips the greedy allocation)
	sepFit: 4, // dct/pcar + blobs: ALS iterations refitting the separable control tables against the rendered result (0 = cosine samples)
	sepBase: false, // with sepFit: let the base colour follow every component (one extra calc sum, about -0.01 dE)
	cfl: null, // chroma-from-luma: [levels of the a slope, levels of the b slope] (0/1 = none). blob a = A + sa*(L_blob - L_base)
	cflForm: "rcs", // CSS form of cfl: "rcs" (relative colour syntax reads the blob's L back) | "mix" (two per-row endpoint colours, color-mix in oklab driven by the blob's L; only when no chroma term varies along x)
	cflClip: 0.6, // training slopes are clipped to +-this before the weighted Lloyd tables are trained
	cflTable: null, // optional explicit slope tables [[...a levels], [...b levels]]
	cl: 0, // encoder objective: + cl * mean chroma-only distance (stage 2)
	sl: 0, // encoder objective: + sl * |mean chroma magnitude of render - of source|
	matrix: "sampled", // dct only: "sampled" (separable tables, row-function decoder) | "ls" (dense LS-solved matrix; diagnostic)
};

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const pct = (v) => `${num(r4(v * 100))}%`;

export async function build(userCfg) {
	const cfg = { ...DEFAULTS, ...userCfg };
	const [nx, ny] = cfg.nodes;
	const limit = cfg.bits ? 2n ** BigInt(cfg.bits) : 10n ** BigInt(cfg.digits) < 2n ** 53n ? 10n ** BigInt(cfg.digits) : 2n ** 53n;
	const rows = await trainRows();
	const TW = 48;
	const TH = 32; // canonical 3:2 frame for projections

	// ---- renderer ---------------------------------------------------------------------------
	const rnd = cfg.renderer === "cross" ? crossRenderer(cfg) : blobRenderer(cfg);
	const linT = rnd.linear(TW, TH);

	// ---- candidate pool: ideal basis function + control-space vector M ------------------------
	// Each entry: { ch, id, dc, u, v | k, coef(row), phi (ideal image at TW×TH), M (controls of its channel) }
	const pool = [];
	const rotated = cfg.basis === "pcar"; // PCA components expressed as sparse combinations of separable cosines
	const sep = (cfg.basis === "dct" && cfg.matrix !== "ls") || rotated; // separable decoder (row function) vs dense matrix
	// Separable control tables: the control value of cosine (u,v) at cell (i,j) is PX[u][i]*PY[v][j] (+ BASE for the
	// base colour). Plain cosine samples by default; "sepFit" refits them by alternating least squares so that the
	// RENDERED result (blob compositing included) matches the ideal cosines, weighted by training variance.
	const sepTables = sep ? rnd.sepTables(cfg, linT, TW, TH) : null;
	const dctM = (ch, u, v) => rnd.dctControls(ch, u, v, sepTables);
	if (cfg.basis === "dct") {
		const order = [];
		for (let c = 0; c < 3; c++) basis.list.forEach(([u, v], d) => order.push({ c, d, u, v, variance: basis.dctVar[c][d] }));
		order.sort((a, b) => b.variance - a.variance);
		for (const o of order) {
			if (!rnd.allows(o.c, o.u, o.v, cfg)) continue;
			pool.push({ ch: o.c, id: `${"Lab"[o.c]}${o.u},${o.v}`, dc: o.u === 0 && o.v === 0, u: o.u, v: o.v, coef: (r) => r[o.c * D + o.d], phi: dctImage(o.u, o.v, TW, TH), M: sep ? dctM(o.c, o.u, o.v) : Float64Array.from(lsq(linT, dctImage(o.u, o.v, TW, TH), 1e-5), r4) });
		}
	} else {
		if (cfg.renderer !== "blobs") throw new Error("pca needs the blobs renderer");
		const names = ["pcaL", "pcaA", "pcaB"];
		const r3 = (v) => Math.round(v * 1e3) / 1e3;
		const order = [];
		for (let c = 0; c < 3; c++) basis[names[c]].values.forEach((variance, k) => order.push({ c, k, variance }));
		order.sort((a, b) => b.variance - a.variance);
		const maxK = [Math.min(60, Math.floor(nx * ny * 0.9)), cfg.chromaPool * cfg.chromaPool, cfg.chromaPool * cfg.chromaPool];
		for (const o of order) {
			if (o.k >= maxK[o.c]) continue;
			const vec = basis[names[o.c]].vectors[o.k];
			const phi = comboImage(vec, TW, TH);
			let M;
			let rot = null;
			if (rotated) {
				// keep the cosines the renderer can show whose weight is at least rotMin; M is their combination
				rot = basis.list.map(([u, v], d) => ({ u, v, w: r3(vec[d]) })).filter((t) => Math.abs(t.w) >= cfg.rotMin && rnd.allows(o.c, t.u, t.v, cfg));
				if (!rot.length) continue;
				M = new Float64Array(linT.length);
				for (const t of rot) { const m = dctM(o.c, t.u, t.v); for (let j = 0; j < M.length; j++) M[j] += t.w * m[j]; }
			} else M = Float64Array.from(lsq(linT, phi, 1e-5), r4);
			pool.push({ ch: o.c, id: `${"Lab"[o.c]}${o.k}`, dc: o.k === 0, k: o.k, rot, coef: (r) => { let s = 0; for (let d = 0; d < D; d++) s += vec[d] * r[o.c * D + d]; return s; }, phi, M });
		}
	}
	// scale between ideal coefficients and decoder coefficients: v_decoder = c_ideal * s
	const lin = (M, ch) => rnd.linearImage(M, ch, linT);
	for (const c of pool) {
		const psi = lin(c.M, c.ch);
		c.scale = dot(psi, c.phi) / Math.max(1e-9, dot(psi, psi));
		c.weight = c.ch === 0 ? 1 : cfg.chromaWeight;
	}

	// ---- allocation + level tables ------------------------------------------------------------
	const forced = new Map();
	pool.forEach((c, k) => { if (c.dc && c.ch > 0) forced.set(k, cfg.chromaDc[c.ch - 1]); });
	const cflProduct = BigInt((cfg.cfl ?? []).reduce((x, n) => x * (n > 1 ? n : 1), 1));
	const trained = trainCodec(rows, pool, { limit: limit / cflProduct, gainLevels: cfg.gainLevels, forced, pow2: cfg.pow2, maxLevels: cfg.maxLevels, fixed: cfg.fixedLevels });
	const comps = [];
	pool.forEach((c, k) => {
		if (trained.levels[k] < 2) return;
		const raw = trained.tables[k].map((v) => v * c.scale);
		const deg = cfg.dequant === "uniform" ? 1 : cfg.polyDeg;
		const table = cfg.dequant === "table" ? raw.map((v) => sig(v, 4)) : null;
		const poly = cfg.dequant === "table" ? null : polyFit(raw, deg).map((v) => sig(v, 4));
		comps.push({ ...c, n: trained.levels[k], gain: !c.dc && cfg.gainLevels > 1, poly, table: table ?? Array.from({ length: trained.levels[k] }, (_, i) => polyEval(poly, i)) });
	});
	const gainPoly = cfg.gainLevels > 1 ? polyFit(trained.gains, 3).map((v) => sig(v, 4)) : null;
	const gains = gainPoly ? Array.from({ length: cfg.gainLevels }, (_, i) => polyEval(gainPoly, i)) : [1];

	// ---- chroma-from-luma slopes: per-image fields; blob chroma += slope * (clamp(L_blob) - L_base) ----------------
	const cfl = [];
	if (cfg.cfl) {
		if (!sep || cfg.renderer !== "blobs" || cfg.sepBase || cfg.basis !== "dct") throw new Error("cfl needs the separable dct blob decoder without sepBase");
		const lumaAc = comps.filter((c) => c.ch === 0 && !c.dc).map((c) => basis.list.findIndex(([a, b]) => a === c.u && b === c.v));
		for (const ch of [1, 2]) {
			const n = cfg.cfl[ch - 1];
			if (!(n > 1)) continue;
			let raw = cfg.cflTable?.[ch - 1];
			if (!raw) {
				// LS slope of the chroma coefficients on the coded luma cosines of every training image, weighted by luma energy
				const xs = [], ws = [];
				for (const r of rows) { let nu = 0, de = 0; for (const d of lumaAc) { nu += r[d] * r[ch * D + d]; de += r[d] * r[d]; } if (de > 1e-9) { xs.push(Math.max(-cfg.cflClip, Math.min(cfg.cflClip, nu / de))); ws.push(de); } }
				raw = lloydW(xs, ws, n);
			}
			const poly = polyFit(raw, cfg.polyDeg).map((v) => sig(v, 4));
			cfl.push({ ch, id: `s${"Lab"[ch]}`, n, poly, table: Array.from({ length: n }, (_, i) => polyEval(poly, i)) });
		}
		for (const s of cfl) s.zero = s.table.reduce((b, v, i) => (Math.abs(v) < Math.abs(s.table[b]) ? i : b), 0);
	}

	// ---- mean (control space) ----------------------------------------------------------------
	// dct: mean DCT coefficients folded into per-(u,v) constants; pca: per-control constants.
	const meanCtl = rnd.emptyControls();
	const meanCoef = []; // dct only: { ch, u, v, value }
	if (sep) {
		for (let c = 0; c < 3; c++) basis.list.forEach(([u, v], d) => {
			const m = basis.mean[c * D + d];
			const coded = rotated ? (comps.some((x) => x.ch === c && x.rot.some((t) => t.u === u && t.v === v)) ? { M: dctM(c, u, v) } : null) : comps.find((x) => x.ch === c && x.u === u && x.v === v);
			if (!rnd.allows(c, u, v, cfg, true) || (!coded && Math.abs(m) < cfg.meanMin[c ? 1 : 0])) return;
			const M = coded ? coded.M : dctM(c, u, v);
			const psi = lin(M, c);
			const value = sig(m * (dot(psi, dctImage(u, v, TW, TH)) / dot(psi, psi)), 4);
			if (!value) return;
			meanCoef.push({ ch: c, u, v, value });
			const ctl = meanCtl["Lab"[c]];
			for (let j = 0; j < ctl.length; j++) ctl[j] += value * M[j];
		});
	} else {
		for (let c = 0; c < 3; c++) {
			const mu = comboImage(basis.mean.slice(c * D, (c + 1) * D), TW, TH, 0);
			meanCtl["Lab"[c]].set(Float64Array.from(lsq(linT, mu, 1e-5), r4));
		}
	}

	// ---- bit / radix layout: field f has m_f levels and place value S_f; payload = sum idx_f S_f ----
	const fields = [];
	let place = 1;
	const addField = (name, m) => { fields.push({ name, m, S: place }); place *= m; };
	if (cfg.gainLevels > 1) addField("gain", cfg.gainLevels);
	// widest fields last: fewer digits when their index is small
	[...comps, ...cfl].sort((a, b) => a.n - b.n).forEach((c) => { c.field = fields.length; addField(c.id, c.n); });
	const total = place;
	if (BigInt(total) > limit || total > 2 ** 53) throw new Error("layout exceeds the payload limit");
	const gainField = cfg.gainLevels > 1 ? 0 : -1;

	// ---- JS model of the decoder ----------------------------------------------------------------
	const K = comps.length;
	const decGain = { dc: 1, ac: 1 };
	const unpack = (payload) => fields.map((f) => Math.floor(payload / f.S) % f.m);
	const pack = (idx) => { let p = 0n; fields.forEach((f, i) => { p += BigInt(idx[i]) * BigInt(f.S); }); return Number(p); };
	const controls = (idx, ctl = rnd.emptyControls()) => {
		ctl.L.set(meanCtl.L); ctl.a.set(meanCtl.a); ctl.b.set(meanCtl.b);
		const g = gainField >= 0 ? gains[idx[gainField]] : 1;
		for (const c of comps) {
			const v = (c.gain ? g : 1) * c.table[idx[c.field]];
			const t = ctl["Lab"[c.ch]];
			const M = c.M;
			for (let j = 0; j < t.length; j++) t[j] += v * M[j];
		}
		if (cfl.length || decGain.ac !== 1 || decGain.dc !== 1) {
			const n = ctl.L.length - 1;
			const ref = ctl.L[n];
			for (const s of cfl) {
				const k = s.table[idx[s.field]];
				if (!k) continue;
				const t = ctl["Lab"[s.ch]];
				for (let j = 0; j < n; j++) { const L = ctl.L[j]; t[j] += k * ((L < 0 ? 0 : L > 1 ? 1 : L) - ref); }
			}
			// experiment only (not in the CSS): encoder-unaware gain on the base chroma (dc) and on the deviation from it (ac)
			if (decGain.ac !== 1 || decGain.dc !== 1) for (const t of [ctl.a, ctl.b]) { const base = t[n]; for (let j = 0; j <= n; j++) t[j] = base * decGain.dc + (t[j] - base) * decGain.ac; }
		}
		return ctl;
	};
	const scratchCtl = rnd.emptyControls();
	const tgtSat = new WeakMap();
	const objective = (target, rgb, scratch) => {
		if (!cfg.cl && !cfg.sl) return meanDist(target, rgb, scratch);
		const lab = rgbToLabPlanar(rgb, scratch);
		const P = rgb.length / 3;
		let s = 0, c = 0, m = 0;
		for (let p = 0; p < P; p++) {
			const x = lab[p] - target[p], y = lab[p + P] - target[p + P], z = lab[p + 2 * P] - target[p + 2 * P];
			s += Math.sqrt(x * x + y * y + z * z);
			c += Math.sqrt(y * y + z * z);
			m += Math.hypot(lab[p + P], lab[p + 2 * P]);
		}
		let extra = cfg.cl * (c / P);
		if (cfg.sl) {
			if (!tgtSat.has(target)) { let t = 0; for (let p = 0; p < P; p++) t += Math.hypot(target[p + P], target[p + 2 * P]); tgtSat.set(target, t / P); }
			extra += cfg.sl * Math.abs(m / P - tgtSat.get(target));
		}
		return s / P + extra;
	};
	const renderIdx = (idx, w, h, out = new Float64Array(3 * w * h)) => rnd.render(controls(idx, scratchCtl), w, h, out);
	const render = (payload, w, h, out) => renderIdx(unpack(payload), w, h, out);

	// ---- encoder: linear-model coordinate descent, then exact-model refinement --------------------
	const builtCache = new Map();
	const linearModel = (w, h) => {
		const key = `${w}x${h}`;
		if (builtCache.has(key)) return builtCache.get(key);
		const P = w * h;
		const linWH = rnd.linear(w, h);
		const plane = (M, ch) => { const v = new Float64Array(3 * P); v.set(rnd.linearImage(M, ch, linWH), ch * P); return v; };
		const mean = new Float64Array(3 * P);
		for (let c = 0; c < 3; c++) mean.set(rnd.linearImage(meanCtl["Lab"[c]], c, linWH), c * P);
		const built = { K, Phi: comps.map((c) => plane(c.M, c.ch)), mean, P, planes: comps.map((c) => [c.ch]) };
		builtCache.set(key, built);
		return built;
	};
	function encodeLab(target, w, h, { refine = cfg.refine } = {}) {
		const built = linearModel(w, h);
		// stage 1: per gain, coordinate descent on the linearised model (squared error, then mean Oklab distance)
		const starts = gains.map((g, gi) => {
			const levels = comps.map((c) => Float64Array.from(c.table, (v) => (c.gain ? v * g : v)));
			const e = encodeQuant(built, target, levels, { mode: "cd1" });
			return { cost: e.cost, idx: e.idx, gi };
		}).sort((a, b) => a.cost - b.cost);
		const out = new Float64Array(3 * w * h);
		const scratch = new Float64Array(3 * w * h);
		let best = null;
		// stage 2: coordinate descent over every field (gain included) on the exact decoder model
		for (const start of starts.slice(0, refine ? cfg.refineStarts : 1)) {
			const idx = new Int32Array(fields.length);
			if (gainField >= 0) idx[gainField] = start.gi;
			comps.forEach((c, k) => { idx[c.field] = start.idx[k]; });
			for (const s of cfl) idx[s.field] = s.zero;
			const costOf = () => objective(target, renderIdx(idx, w, h, out), scratch);
			let cost = costOf();
			if (refine) {
				for (let sweep = 0; sweep < 6; sweep++) {
					let changed = false;
					for (let f = 0; f < fields.length; f++) {
						const m = fields[f].m;
						const cur = idx[f];
						let keep = cur;
						const lo = m <= 8 ? 0 : Math.max(0, cur - 3);
						const hi = m <= 8 ? m - 1 : Math.min(m - 1, cur + 3);
						for (let q = lo; q <= hi; q++) {
							if (q === cur) continue;
							idx[f] = q;
							const e = costOf();
							if (e < cost - 1e-9) { cost = e; keep = q; }
						}
						idx[f] = keep;
						if (keep !== cur) changed = true;
					}
					if (!changed) break;
				}
			}
			if (!best || cost < best.cost) best = { idx, cost, linearCost: start.cost };
		}
		return { idx: best.idx, payload: pack(best.idx), cost: best.cost, linearCost: best.linearCost };
	}

	// ---- CSS ------------------------------------------------------------------------------------
	const css = emitCss({ cfg, rnd, comps, cfl, fields, gainPoly, gainField, meanCtl, meanCoef, sep, nx, ny, sepTables });

	// ---- harness encode() with a disk cache -------------------------------------------------------
	const hash = createHash("sha1").update(JSON.stringify({ cfg, VERSION, css })).digest("hex").slice(0, 12);
	const cacheDir = join(CACHE, `enc-${hash}`);
	const wrap = (payload) => (cfg.carrier === "style" ? { style: `--${cfg.attr}:${payload}` } : { attrs: { [cfg.attr]: String(payload) } });
	async function encode(imagePath) {
		const file = join(cacheDir, `${createHash("sha1").update(imagePath).digest("hex").slice(0, 16)}.json`);
		if (existsSync(file)) return wrap(JSON.parse(readFileSync(file, "utf8")).payload);
		const img = await prepareImage(imagePath);
		const e = encodeLab(img.lab32, img.w32, img.h32);
		if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
		writeFileSync(file, JSON.stringify({ payload: e.payload, cost: e.cost }));
		return wrap(e.payload);
	}

	const bits = Math.log2(total);
	const layout = `${fields.map((f) => `${f.name}:${f.m}`).join(" ")} | product ${total} (${bits.toFixed(2)} bits, max ${String(total - 1).length} digits)`;
	return { cfg, css, comps, cfl, decGain, fields, gains, total, bits, layout, meanCtl, rnd, unpack, pack, controls, render, renderIdx, encodeLab, encode, wrap, linearModel };
}

// ===============================================================================================
// Renderers

function blobRenderer(cfg) {
	const [nx, ny] = cfg.nodes;
	const n = nx * ny;
	const wCache = new Map();
	const weights = (w, h) => {
		const key = `${w}x${h}`;
		if (!wCache.has(key)) wCache.set(key, blobWeights(w, h, nx, ny, cfg.R, cfg.Ry ?? cfg.R));
		return wCache.get(key);
	};
	const rgb = new Float64Array(3 * (n + 1));
	return {
		kind: "blobs",
		emptyControls: () => ({ L: new Float64Array(n + 1), a: new Float64Array(n + 1), b: new Float64Array(n + 1) }),
		/** which DCT components the renderer can show (mean = true: also as constant-only terms) */
		allows: (ch, u, v, c) => (ch === 0 ? u < nx && v < ny : u < c.chromaPool && v < c.chromaPool),
		/** control vector of a separable cosine: PX[u][i]*PY[v][j] per cell, BASE[u][v] for the base colour */
		dctControls: (ch, u, v, t) => {
			const M = new Float64Array(n + 1);
			for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) M[j * nx + i] = Math.round(t.PX[u][i] * t.PY[v][j] * 1e8) / 1e8;
			M[n] = t.BASE[u][v];
			return M;
		},
		sepTables: (c, W, w, h) => {
			const PX = Array.from({ length: nx }, (_, u) => Float64Array.from(cosSamples(u, nx), r4));
			const PY = Array.from({ length: ny }, (_, v) => Float64Array.from(cosSamples(v, ny), r4));
			const BASE = Array.from({ length: nx }, (_, u) => Float64Array.from({ length: ny }, (_, v) => (u === 0 && v === 0 ? 1 : 0)));
			if (!c.sepFit) return { PX, PY, BASE };
			const P = w * h;
			const wt = (u, v) => Math.sqrt(basis.dctVar[0][basis.list.findIndex(([a, b]) => a === u && b === v)]);
			const phi = (u, v) => dctImage(u, v, w, h);
			// column images for a fixed row table (and vice versa)
			const colImg = (i, qv) => { const o = new Float64Array(P); for (let j = 0; j < ny; j++) { const m = qv[j]; const wj = W[j * nx + i]; for (let p = 0; p < P; p++) o[p] += m * wj[p]; } return o; };
			const rowImg = (j, pu) => { const o = new Float64Array(P); for (let i = 0; i < nx; i++) { const m = pu[i]; const wj = W[j * nx + i]; for (let p = 0; p < P; p++) o[p] += m * wj[p]; } return o; };
			const wb = W[n];
			const wbb = dot(wb, wb);
			for (let it = 0; it < c.sepFit; it++) {
				for (let u = 1; u < nx; u++) {
					// unknown PX[u]; stack the equations of every v
					const G = Array.from({ length: nx }, () => new Float64Array(P * ny));
					const t = new Float64Array(P * ny);
					for (let v = 0; v < ny; v++) {
						const s = wt(u, v);
						const f = phi(u, v);
						for (let p = 0; p < P; p++) t[v * P + p] = s * (f[p] - BASE[u][v] * wb[p]);
						for (let i = 0; i < nx; i++) { const g = colImg(i, PY[v]); for (let p = 0; p < P; p++) G[i][v * P + p] = s * g[p]; }
					}
					PX[u] = Float64Array.from(lsq(G, t, 1e-9), r4);
				}
				for (let v = 1; v < ny; v++) {
					const G = Array.from({ length: ny }, () => new Float64Array(P * nx));
					const t = new Float64Array(P * nx);
					for (let u = 0; u < nx; u++) {
						const s = wt(u, v);
						const f = phi(u, v);
						for (let p = 0; p < P; p++) t[u * P + p] = s * (f[p] - BASE[u][v] * wb[p]);
						for (let j = 0; j < ny; j++) { const g = rowImg(j, PX[u]); for (let p = 0; p < P; p++) G[j][u * P + p] = s * g[p]; }
					}
					PY[v] = Float64Array.from(lsq(G, t, 1e-9), r4);
				}
				if (c.sepBase) for (let u = 0; u < nx; u++) for (let v = 0; v < ny; v++) {
					if (u === 0 && v === 0) continue;
					const f = phi(u, v);
					let r = 0;
					for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) r += PX[u][i] * PY[v][j] * dot(W[j * nx + i], wb);
					BASE[u][v] = r4((dot(f, wb) - r) / wbb);
				}
			}
			return { PX, PY, BASE };
		},
		linear: weights,
		linearImage: (M, ch, W) => {
			const img = new Float64Array(W[0].length);
			for (let j = 0; j <= n; j++) {
				const m = M[j];
				if (!m) continue;
				const wj = W[j];
				for (let p = 0; p < img.length; p++) img[p] += m * wj[p];
			}
			return img;
		},
		render: (ctl, w, h, out) => {
			const W = weights(w, h);
			const P = w * h;
			for (let j = 0; j <= n; j++) oklabToSrgb(ctl.L[j], ctl.a[j], ctl.b[j], rgb, 3 * j);
			out.fill(0);
			for (let j = 0; j <= n; j++) {
				const wj = W[j];
				const r = rgb[3 * j];
				const g = rgb[3 * j + 1];
				const b = rgb[3 * j + 2];
				for (let p = 0; p < P; p++) {
					const x = wj[p];
					if (x === 0) continue;
					out[3 * p] += x * r;
					out[3 * p + 1] += x * g;
					out[3 * p + 2] += x * b;
				}
			}
			return out;
		},
	};
}

// Crossed gradients, L(x,y) ~ g(y) + f(x). Controls: L = [g_0..g_{ny-1} (Oklab L of the vertical stops),
// f_0..f_{nx-1} (grey offsets of the horizontal stops, gamma-sRGB units)], a/b = [ny] (per vertical stop).
//   "add":  exact sum in sRGB through a difference chain. Layers, bottom to top: inverted vertical gradient
//           1 - G(y); difference with f+ = max(f,0); difference with white; difference with f- = max(-f,0).
//           out = | 1 - |1 - G - f+| - f- |  (= G + f wherever that stays inside [0,1]).
//   "hard": out = hard-light(G(y), 0.5 + f(x)) per channel; G interpolates in Oklab. Two layers.
function crossRenderer(cfg) {
	const [nx, ny] = cfg.nodes;
	const hCache = new Map();
	const hat = (w, h) => {
		const key = `${w}x${h}`;
		if (!hCache.has(key)) hCache.set(key, { hx: hats(nx, w), hy: hats(ny, h) });
		return hCache.get(key);
	};
	const KAPPA = 0.9; // d(Oklab L) / d(gamma grey) near mid-tones, only used by the linearised model
	const stops = new Float64Array(3 * ny);
	const tmp = new Float64Array(3);
	const hard = cfg.crossBlend === "hard";
	return {
		kind: "cross",
		emptyControls: () => ({ L: new Float64Array(ny + nx), a: new Float64Array(ny), b: new Float64Array(ny) }),
		allows: (ch, u, v, c) => (ch === 0 ? (u === 0 && v < ny) || (v === 0 && u < nx) : u === 0 && v < Math.min(ny, c.chromaPool)),
		dctControls: (ch, u, v, t) => {
			if (ch > 0) return Float64Array.from(t.PY[v]);
			const M = new Float64Array(ny + nx);
			if (u === 0) M.set(t.PY[v], 0);
			else M.set(t.PX[u], ny);
			return M;
		},
		/** stop values of each cosine: least-squares projection onto the piecewise-linear stops */
		sepTables: () => {
			const proj = (n, u) => {
				const m = 96;
				const target = Float64Array.from({ length: m }, (_, i) => (u ? Math.SQRT2 * Math.cos((Math.PI * u * (i + 0.5)) / m) : 1));
				return u ? Float64Array.from(lsq(hats(n, m), target, 1e-9), r4) : new Float64Array(n).fill(1);
			};
			return { PX: Array.from({ length: nx }, (_, u) => proj(nx, u)), PY: Array.from({ length: ny }, (_, v) => proj(ny, v)) };
		},
		linear: (w, h) => {
			const { hx, hy } = hat(w, h);
			const img = (fn) => { const o = new Float64Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = fn(x, y); return o; };
			return { g: hy.map((k) => img((x, y) => k[y])), f: hx.map((k) => img((x) => k[x] * KAPPA)) };
		},
		linearImage: (M, ch, W) => {
			const img = new Float64Array(W.g[0].length);
			const add = (m, k) => { if (m) for (let p = 0; p < img.length; p++) img[p] += m * k[p]; };
			for (let j = 0; j < ny; j++) add(M[j], W.g[j]);
			if (ch === 0) for (let i = 0; i < nx; i++) add(M[ny + i], W.f[i]);
			return img;
		},
		render: (ctl, w, h, out) => {
			const { hx, hy } = hat(w, h);
			const clip = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
			if (!hard) for (let j = 0; j < ny; j++) oklabToSrgbRaw(ctl.L[j], ctl.a[j], ctl.b[j], stops, 3 * j);
			for (let y = 0; y < h; y++) {
				let r = 0, g = 0, b = 0;
				if (hard) {
					// vertical gradient interpolated in Oklab (CSS default for oklab() stops); L is clamped per stop
					let L = 0, A = 0, B = 0;
					for (let j = 0; j < ny; j++) { const k = hy[j][y]; if (k) { L += k * clip(ctl.L[j]); A += k * ctl.a[j]; B += k * ctl.b[j]; } }
					oklabToSrgb(L, A, B, tmp, 0);
					r = tmp[0]; g = tmp[1]; b = tmp[2];
				} else {
					// inverted vertical gradient, interpolated in sRGB, clipped when painted
					for (let j = 0; j < ny; j++) { const k = hy[j][y]; if (k) { r += k * (1 - stops[3 * j]); g += k * (1 - stops[3 * j + 1]); b += k * (1 - stops[3 * j + 2]); } }
					r = clip(r); g = clip(g); b = clip(b);
				}
				for (let x = 0; x < w; x++) {
					const o = 3 * (y * w + x);
					if (hard) {
						let s = 0;
						for (let i = 0; i < nx; i++) { const k = hx[i][x]; if (k) s += k * clip(0.5 + ctl.L[ny + i]); }
						out[o] = s <= 0.5 ? 2 * s * r : 1 - 2 * (1 - s) * (1 - r);
						out[o + 1] = s <= 0.5 ? 2 * s * g : 1 - 2 * (1 - s) * (1 - g);
						out[o + 2] = s <= 0.5 ? 2 * s * b : 1 - 2 * (1 - s) * (1 - b);
					} else {
						let fp = 0, fm = 0;
						for (let i = 0; i < nx; i++) { const k = hx[i][x]; if (k) { const f = ctl.L[ny + i]; if (f > 0) fp += k * clip(f); else fm += k * clip(-f); } }
						out[o] = Math.abs(1 - Math.abs(r - fp) - fm);
						out[o + 1] = Math.abs(1 - Math.abs(g - fp) - fm);
						out[o + 2] = Math.abs(1 - Math.abs(b - fp) - fm);
					}
				}
			}
			return out;
		},
	};
}

// ===============================================================================================
// CSS emission

function emitCss({ cfg, rnd, comps, cfl, fields, gainPoly, gainField, meanCtl, meanCoef, sep, nx, ny, sepTables }) {
	const reserved = new Set(["n", "g", "y", "d", "r", "h", "x"]);
	const letters = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"].filter((c) => !reserved.has(c));
	let next = 0;
	const fresh = () => (next < letters.length ? letters[next++] : `_${next++}`);
	const params = []; // typed default parameters of the outer function: evaluated once per element
	const field = (f, top) => (f.S === 1 ? `mod(var(--n),${f.m})` : top ? `round(down,var(--n)/${f.S})` : `mod(round(down,var(--n)/${f.S}),${f.m})`);
	const horner = (p, x) => {
		// p0 + x*(p1 + x*(p2 + x*p3))
		let s = num(p[p.length - 1]);
		for (let e = p.length - 2; e >= 0; e--) s = `${num(p[e])} + ${x}*${e === p.length - 2 ? s : `(${s})`}`;
		return s;
	};
	const lookup = (table, x) => `if(${table.slice(0, -1).map((v, i) => `style(${x}:${i}):${num(v)}`).join(";")};else:${num(table[table.length - 1])})`;
	const levelExpr = (poly, table, f, top) => {
		// CSS expression for poly(index) or the table lookup; registers an index parameter when the index is used more than once
		let x = field(f, top);
		if (table || poly.length > 2) {
			const name = `--${fresh()}`;
			params.push(`${name} <number>:${x}`);
			if (table) return lookup(table, name);
			x = `var(${name})`;
		}
		return horner(poly, x);
	};
	const top = fields.length - 1;
	if (gainField >= 0) params.push(`--g <number>:calc(${levelExpr(gainPoly, null, fields[gainField], gainField === top)})`);
	// one typed parameter per coded component: mean constant + gain * dequantised level
	const meanOf = (c) => (sep ? (meanCoef.find((m) => m.ch === c.ch && m.u === c.u && m.v === c.v)?.value ?? 0) : 0);
	for (const c of comps) {
		// without a gain the mean constant folds into the polynomial / table
		const m = meanOf(c);
		const fold = c.gain ? 0 : m;
		const useTable = cfg.dequant === "table";
		const e = levelExpr(useTable ? null : [sig(c.poly[0] + fold, 4), ...c.poly.slice(1)], useTable ? c.table.map((v) => sig(v + fold, 4)) : null, fields[c.field], c.field === top);
		c.var = `--${fresh()}`;
		params.push(`${c.var} <number>:calc(${c.gain ? `${m ? `${num(m)} + ` : ""}var(--g)*(${e})` : e})`);
	}
	for (const s of cfl) {
		s.var = `--${fresh()}`;
		params.push(`${s.var} <number>:calc(${levelExpr(s.poly, null, fields[s.field], s.field === top)})`);
	}
	const sel = cfg.carrier === "style" ? `[style*="--${cfg.attr}:"]` : `[${cfg.attr}]`;
	const arg = cfg.carrier === "style" ? `var(--${cfg.attr})` : `attr(${cfg.attr} type(*))`;
	// Optional flat-colour fallback for engines without @function: a plain declaration that decodes only the three DC
	// fields. Engines that do not know dashed functions drop the second `background` declaration at parse time.
	let fallback = "";
	if (cfg.fallback) {
		const dcOf = (ch) => {
			const c = comps.find((x) => x.ch === ch && x.dc);
			if (!c) return num(sig(sep ? (meanCoef.find((m) => m.ch === ch && m.u === 0 && m.v === 0)?.value ?? 0) : meanCtl["Lab"[ch]][0], 4));
			const f = fields[c.field];
			const x = field(f, c.field === top).replaceAll("var(--n)", arg);
			const m = sep && cfg.basis !== "pcar" ? meanOf(c) : sep ? (meanCoef.find((q) => q.ch === ch && q.u === 0 && q.v === 0)?.value ?? 0) : meanCtl["Lab"[ch]][meanCtl.L.length - 1];
			return `calc(${horner([sig(c.poly[0] + m, 4), ...c.poly.slice(1)], x)})`;
		};
		fallback = `background:oklab(${dcOf(0)} ${dcOf(1)} ${dcOf(2)});`;
	}
	const sum = (terms) => {
		// terms: [coefficient (number), css factor or null]
		// constants are merged and printed with 4 significant digits (the JS model uses the same rounded value, see meanCtl)
		const konst = sig(terms.filter(([, x]) => x == null).reduce((a, [k]) => a + k, 0), 4);
		terms = [...terms.filter(([, x]) => x != null), [konst, null]];
		const parts = terms.filter(([k]) => k !== 0).map(([k, x]) => (x == null ? num(k) : k === 1 ? x : k === -1 ? `-1*${x}` : `${x}*${num(k)}`));
		if (!parts.length) return "0";
		return parts.length === 1 && !/[*+ ]/.test(parts[0]) ? parts[0] : `calc(${parts.join(" + ")})`;
	};
	let helpers = "";
	let result;
	if (rnd.kind === "blobs") {
		const n = nx * ny;
		// "tile": each blob is a closest-side ellipse in its own background tile (2R/nx × 2R/ny of the box), so the
		// rasteriser only touches the blob's bounding box; otherwise full-size layers with an explicit radius.
		const tw = (2 * cfg.R) / nx;
		const th = (2 * (cfg.Ry ?? cfg.R)) / ny;
		const tile = cfg.tile && tw < 0.98 && th < 0.98;
		const posX = (i) => (tile ? pct(((i + 0.5) / nx - tw / 2) / (1 - tw)) : pct((i + 0.5) / nx));
		const posY = (j) => (tile ? pct(((j + 0.5) / ny - th / 2) / (1 - th)) : pct((j + 0.5) / ny));
		const blob = (x, y, colour) => (tile ? `radial-gradient(closest-side,${colour},#0000) ${x} ${y}` : `radial-gradient(${pct(cfg.R / nx)} ${pct((cfg.Ry ?? cfg.R) / ny)} at ${x} ${y},${colour},#0000)`);
		const tail = tile ? `;background-size:${pct(tw)} ${pct(th)};background-repeat:no-repeat` : "";
		if (sep) {
			// separable form: one row function; per row the column transform (typed, computed once), per blob the row transform
			let all;
			if (cfg.basis === "pcar") {
				// rotation: one typed parameter per cosine (u,v) = mean + sum of the PCA values that contain it
				all = [];
				const keys = new Map();
				for (const c of comps) for (const t of c.rot) { const key = `${c.ch},${t.u},${t.v}`; if (!keys.has(key)) keys.set(key, { ch: c.ch, u: t.u, v: t.v, terms: [] }); keys.get(key).terms.push([t.w, `var(${c.var})`]); }
				for (const m of meanCoef) { const key = `${m.ch},${m.u},${m.v}`; if (!keys.has(key)) keys.set(key, { ch: m.ch, u: m.u, v: m.v, terms: [] }); keys.get(key).terms.push([m.value, null]); }
				for (const k of keys.values()) {
					const e = sum(k.terms);
					if (k.terms.length === 1) { all.push(k.terms[0][1] && k.terms[0][0] === 1 ? { ch: k.ch, u: k.u, v: k.v, css: e } : k.terms[0][1] ? null : { ch: k.ch, u: k.u, v: k.v, css: null, value: k.terms[0][0] }); if (all[all.length - 1]) continue; all.pop(); }
					const name = `--${fresh()}`;
					params.push(`${name} <number>:${e.startsWith("calc") ? e : `calc(${e})`}`);
					all.push({ ch: k.ch, u: k.u, v: k.v, css: `var(${name})` });
				}
			} else all = [...comps.map((c) => ({ ch: c.ch, u: c.u, v: c.v, css: `var(${c.var})` })), ...meanCoef.filter((m) => !comps.some((c) => c.ch === m.ch && c.u === m.u && c.v === m.v)).map((m) => ({ ...m, css: null }))];
			const maxV = Math.max(...all.map((t) => t.v));
			const rowParams = ["--y"];
			for (let v = 1; v <= maxV; v++) rowParams.push(`--q${v}`);
			const chanExpr = [];
			for (let ch = 0; ch < 3; ch++) {
				const us = [...new Set(all.filter((t) => t.ch === ch).map((t) => t.u))].sort((a, b) => a - b);
				const names = new Map();
				for (const u of us) {
					const terms = all.filter((t) => t.ch === ch && t.u === u).sort((a, b) => a.v - b.v);
					const text = terms.map((t) => { const k = t.css ?? num(t.value); return t.v ? `${k}*var(--q${t.v})` : k; }).join(" + ");
					const name = `--${"LAB"[ch]}${u}`;
					rowParams.push(`${name} <number>:calc(${text})`);
					names.set(u, name);
				}
				chanExpr.push((i) => sum(us.map((u) => [sepTables.PX[u][i], `var(${names.get(u)})`])));
			}
			const blobs = [];
			// chroma-from-luma: the blob's own (clamped) L is read back through relative colour syntax
			const l00 = comps.find((c) => c.ch === 0 && c.dc);
			const strip = (e) => (e.startsWith("calc(") ? e.slice(5, -1) : e);
			const withCfl = (e, ch) => { const s = cfl.find((x) => x.ch === ch); return s ? `calc(${strip(e)} + var(${s.var})*(l - var(${l00.var})))` : e; };
			const mix = cfl.length && cfg.cflForm === "mix";
			if (mix) {
				if (all.some((t) => t.ch > 0 && t.u > 0)) throw new Error("cflForm mix needs chroma terms with u = 0 only");
				const end = (ch, L) => { const s = cfl.find((x) => x.ch === ch); const A = `var(--${"LAB"[ch]}0)`; return s ? `calc(${A} + var(${s.var})*(${L} - var(${l00.var})))` : A; };
				rowParams.push(`--e0 <color>:oklab(0 ${end(1, 0)} ${end(2, 0)})`, `--e1 <color>:oklab(1 ${end(1, 1)} ${end(2, 1)})`);
			}
			const colour = (i) => (mix ? `color-mix(in oklab,var(--e0),var(--e1) calc((${strip(chanExpr[0](i))})*100%))` : cfl.length ? `oklab(from oklab(${chanExpr[0](i)} 0 0) l ${withCfl(chanExpr[1](i), 1)} ${withCfl(chanExpr[2](i), 2)})` : `oklab(${chanExpr[0](i)} ${chanExpr[1](i)} ${chanExpr[2](i)})`);
			for (let i = 0; i < nx; i++) blobs.push(blob(posX(i), "var(--y)", colour(i)));
			helpers = `@function --r(${rowParams.join(",")}){result:${blobs.join(",")}}`;
			const rowsCss = [];
			for (let j = 0; j < ny; j++) {
				const args = [posY(j)];
				for (let v = 1; v <= maxV; v++) args.push(num(sepTables.PY[v][j]));
				rowsCss.push(`--r(${args.join(",")})`);
			}
			const dc = (ch) => sum(all.filter((t) => t.ch === ch).map((t) => (t.css ? [sepTables.BASE[t.u][t.v], t.css] : [sepTables.BASE[t.u][t.v] * t.value, null])));
			result = `${rowsCss.join(",")},oklab(${dc(0)} ${dc(1)} ${dc(2)})`;
		} else {
			// matrix form: every blob colour is an explicit calc() sum over the coded components
			const expr = (ch, j) => sum([[meanCtl["Lab"[ch]][j], null], ...comps.filter((c) => c.ch === ch).map((c) => [c.M[j], `var(${c.var})`])]);
			const hoist = [1, 2].map((ch) => {
				const first = expr(ch, 0);
				for (let j = 1; j <= n; j++) if (expr(ch, j) !== first) return null;
				const name = `--${"LAB"[ch]}`;
				params.push(`${name} <number>:${first.startsWith("calc") || first.startsWith("var") ? first : `calc(${first})`}`);
				return `var(${name})`;
			});
			const col = (j) => `oklab(${expr(0, j)} ${hoist[0] ?? expr(1, j)} ${hoist[1] ?? expr(2, j)})`;
			const blobs = [];
			for (let j = 0; j < n; j++) blobs.push(blob(posX(j % nx), posY(Math.floor(j / nx)), col(j)));
			result = `${blobs.join(",")},${col(n)}`;
		}
		return `${helpers}@function --d(--n,${params.join(",")}){result:${result}}${sel}{${fallback}background:--d(${arg})${tail}}`;
	}
	// ---- crossed gradients ---------------------------------------------------------------------
	const all = [...comps.map((c) => ({ ch: c.ch, u: c.u, v: c.v, css: `var(${c.var})` })), ...meanCoef.filter((m) => !comps.some((c) => c.ch === m.ch && c.u === m.u && c.v === m.v)).map((m) => ({ ...m, css: null }))];
	const lin = (terms, table) => sum(terms.map((t) => (t.css ? [table(t), t.css] : [table(t) * t.value, null])));
	// vertical stops: oklab(g_j a_j b_j); horizontal stops: grey offsets f_i (emitted in percent)
	const gExpr = (ch, j) => lin(all.filter((t) => t.ch === ch && t.u === 0), (t) => sepTables.PY[t.v][j]);
	const fExpr = (i) => lin(all.filter((t) => t.ch === 0 && t.u > 0), (t) => r4(sepTables.PX[t.u][i] * 100));
	const yStop = (j) => pct((j + 0.5) / ny);
	const xStop = (i) => pct((i + 0.5) / nx);
	const oklabStop = (j) => `oklab(${gExpr(0, j)} ${gExpr(1, j)} ${gExpr(2, j)})`;
	const unwrap = (e) => (e.startsWith("calc(") ? e.slice(5, -1) : e);
	if (cfg.crossBlend === "hard") {
		const topLayer = `linear-gradient(90deg,${Array.from({ length: nx }, (_, i) => `hsl(0 0% calc(50% + (${unwrap(fExpr(i))})*1%)) ${xStop(i)}`).join(",")})`;
		const bottom = `linear-gradient(${Array.from({ length: ny }, (_, j) => `${oklabStop(j)} ${yStop(j)}`).join(",")})`;
		return `@function --d(--n,${params.join(",")}){result:${topLayer},${bottom}}${sel}{${fallback}background:--d(${arg});background-blend-mode:hard-light,normal}`;
	}
	const fNames = [];
	for (let i = 0; i < nx; i++) { const name = `--${fresh()}`; fNames.push(name); params.push(`${name} <number>:calc(${unwrap(fExpr(i))})`); }
	const grey = (k) => `linear-gradient(90deg,${fNames.map((f, i) => `hsl(0 0% calc(var(${f})*${k}%)) ${xStop(i)}`).join(",")})`;
	const inverted = `linear-gradient(in srgb,${Array.from({ length: ny }, (_, j) => `rgb(from ${oklabStop(j)} calc(255 - r) calc(255 - g) calc(255 - b)) ${yStop(j)}`).join(",")})`;
	return `@function --d(--n,${params.join(",")}){result:${grey(-1)},linear-gradient(#fff,#fff),${grey(1)},${inverted}}${sel}{${fallback}background:--d(${arg});background-blend-mode:difference,difference,difference,normal}`;
}

// ===============================================================================================
// CLI

if (import.meta.main) {
	const { configs } = await import("./configs.mjs");
	const name = process.argv[2];
	if (!configs[name]) {
		console.log(`usage: bun bench/lab/tclow/gen.mjs <config> [--css]\nconfigs: ${Object.keys(configs).join(", ")}`);
		process.exit(1);
	}
	const codec = await build(configs[name]);
	console.log(`${name}: ${codec.layout}`);
	console.log(`css ${codec.css.length} B raw, ${brotliCompressSync(Buffer.from(codec.css)).length} B brotli`);
	if (process.argv.includes("--css")) console.log(codec.css);
}

/** weighted 1-D Lloyd (k-means) levels, sorted */
function lloydW(xs, ws, n, iters = 60) {
	const order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
	const tot = ws.reduce((a, b) => a + b, 0);
	// start at weighted quantiles
	const lv = new Float64Array(n);
	let acc = 0, k = 0;
	for (const i of order) { acc += ws[i]; while (k < n && acc >= ((k + 0.5) / n) * tot) lv[k++] = xs[i]; }
	for (let it = 0; it < iters; it++) {
		const su = new Float64Array(n), sw = new Float64Array(n);
		for (let i = 0; i < xs.length; i++) { let b = 0; for (let j = 1; j < n; j++) if (Math.abs(xs[i] - lv[j]) < Math.abs(xs[i] - lv[b])) b = j; su[b] += ws[i] * xs[i]; sw[b] += ws[i]; }
		for (let j = 0; j < n; j++) if (sw[j] > 0) lv[j] = su[j] / sw[j];
	}
	return Array.from(lv).sort((a, b) => a - b);
}
