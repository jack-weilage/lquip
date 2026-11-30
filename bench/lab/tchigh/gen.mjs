// tchigh generator: config -> { decoder CSS, JS model of that decoder, analysis-by-synthesis encoder }.
// A fork of bench/lab/tclow/gen.mjs for payloads of several numbers (2-6 words of up to 53 bits each):
//   - mixed-radix fields are packed into words; carrier "sorted" = l="A,B[,C]" (ascending, split with
//     min()/clamp()/max()), carrier "fn" = l="--q(A,B,C,…)" (the attribute is the decoder call itself)
//   - separable DCT evaluated strip by strip: one @function call per column (order "cols") or row ("rows") whose
//     typed default parameters do the first 1-D transform; each node's colour is the second 1-D transform
//   - renderers: "cells" = hard cells + one constant alpha-keyed SVG blur filter (separable, symmetric kernel);
//     "blobs" = two-stop radial blobs in background tiles, alpha-over (no filter)
//
//   import { build } from "./gen.mjs";
//   const codec = await build({ words: 2, cap: 2 ** 52, nodes: [10, 7] });
//   codec.css, codec.render(idx, w, h), codec.encodeLab(lab, w, h) -> { idx, cost }, codec.wrap(idx), codec.encode(path)
//
// CLI:  bun bench/lab/tchigh/gen.mjs <config-name> [--css]
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync } from "node:zlib";
import { encodeQuant, prepareImage } from "../codec/lib.mjs";
import { keyFilterUrl } from "../render/lib.mjs";
import { CACHE, D, allocate, basis, packWords, cellKernels, cosSamples, dctImage, dot, lsq, meanDist, num, oklabToSrgb, polyEval, polyFit, sig, sparsify, trainRows, trainTables } from "./lib.mjs";

export const VERSION = 1; // bump to invalidate encode caches when the model changes

export const DEFAULTS = {
	renderer: "cells", // "cells": hard cells + alpha-keyed SVG blur | "blobs": radial blobs, alpha-over
	nodes: [12, 8], // luma render nodes [nx, ny]
	sigma: 0.5, // cells: blur sigma in cells
	alpha: 0.8, // cells: alpha of the painted cells (the filter keys on it)
	R: 2, // blobs: horizontal radius in cells
	Ry: 1.5, // blobs: vertical radius in cells
	order: "rows", // "rows": one function call per row, node colour = sum over u (cheaper) | "cols": per column, sum over v
	words: 2, // number of payload numbers
	cap: 2 ** 52, // range of each word (product of its radices); or caps: [..] per word
	caps: null,
	carrier: "sorted", // "sorted": l="A,B[,C]" ascending | "fn": l="--q(A,B,…)"
	attr: "l",
	fn: "q",
	gainLevels: 8, // per-image gain levels applied to every non-DC component
	chromaDc: [8, 8], // minimum level counts of the a and b DC (the chroma guard); the allocation may raise them
	chromaWeight: 3, // weight of chroma distortion in the allocation
	chromaPool: [2, 2], // chroma candidates: cosines with u < [0], v < [1]
	lumaPool: null, // luma candidates: u < [0], v < [1] (default: the node grid)
	maxLevels: 64,
	dequant: "tan", // "tan": C + A*tan(B*index - D) (index used once) | "poly": cubic in the index (needs an index parameter) | "uniform": linear
	polyDeg: 3,
	meanMin: [0.01, 0.004], // mean-image cosine terms [luma, chroma] below this are dropped unless the component is coded
	sepFit: 4, // blobs: ALS iterations refitting the separable control tables against the rendered blobs
	refine: true, // exact-model coordinate descent after the linear-model encode
	refineStarts: 2,
	fixedLevels: null,
	mirror: true, // cells: nodes k and n-1-k of a strip share even/odd half sums (typed parameters) instead of two full sums
	luma: "dct", // "dct": transform-coded luma | "pcm": one index per node between two per-image endpoints (no transform; rows order, fn carrier)
	pcm: { q: 4, E: 64, chromaBits: 18 }, // pcm: levels per node, endpoint levels, bits given to the chroma cosines
	typedNodes: false, // emit each node's luma sum as a typed parameter of the strip function instead of inline
};

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const pct = (v) => `${num(r4(v * 100))}%`;

export async function build(userCfg) {
	const cfg = { ...DEFAULTS, ...userCfg };
	const [nx, ny] = cfg.nodes;
	const n = nx * ny;
	const caps = cfg.caps ? [...cfg.caps] : cfg.digits ? capsFromDigits(cfg.digits, cfg.carrier) : Array.from({ length: cfg.words }, () => cfg.cap);
	const ends = cfg.digits ? cfg.digits.map((d) => Math.min(10 ** d, 2 ** 53)) : caps.map(() => 2 ** 53); // each word's value stays below this
	const rows = await trainRows();
	const TW = nx > 8 ? 96 : 48;
	const TH = nx > 8 ? 64 : 32; // canonical 3:2 frame for projections
	const rnd = cfg.renderer === "blobs" ? blobRenderer(cfg) : cellRenderer(cfg);
	const linT = rnd.linear(TW, TH);
	const sepTables = rnd.sepTables(cfg, linT, TW, TH);
	const [lu, lv] = cfg.lumaPool ?? [nx, ny];
	const pcm = cfg.luma === "pcm" ? cfg.pcm : null;
	if (pcm && (cfg.carrier !== "fn" || cfg.order !== "rows" || cfg.gainLevels !== 1 || cfg.renderer !== "cells")) throw new Error("pcm luma needs carrier fn, order rows, gainLevels 1 and the cells renderer");
	const allows = (ch, u, v) => (ch === 0 ? !pcm && u < Math.min(nx, lu) && v < Math.min(ny, lv) : u < cfg.chromaPool[0] && v < cfg.chromaPool[1]);
	const controlsOf = (u, v) => {
		const M = new Float64Array(rnd.nCtl);
		for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) M[j * nx + i] = Math.round(sepTables.PX[u][i] * sepTables.PY[v][j] * 1e8) / 1e8;
		if (rnd.hasBase) M[n] = u === 0 && v === 0 ? 1 : 0;
		return M;
	};
	const linImg = (M) => rnd.linearImage(M, linT);

	// ---- candidate pool -------------------------------------------------------------------------
	const order = [];
	for (let c = 0; c < 3; c++) basis.list.forEach(([u, v], d) => order.push({ c, d, u, v, variance: basis.dctVar[c][d] }));
	order.sort((a, b) => b.variance - a.variance);
	const pool = [];
	for (const o of order) {
		if (!allows(o.c, o.u, o.v)) continue;
		const M = controlsOf(o.u, o.v);
		const phi = dctImage(o.u, o.v, TW, TH);
		const psi = linImg(M);
		pool.push({ ch: o.c, id: `${"Lab"[o.c]}${o.u},${o.v}`, dc: o.u === 0 && o.v === 0, u: o.u, v: o.v, coef: (r) => r[o.c * D + o.d], M, scale: dot(psi, phi) / Math.max(1e-9, dot(psi, psi)), weight: o.c === 0 ? 1 : cfg.chromaWeight });
	}

	// ---- allocation + level tables ----------------------------------------------------------------
	const start = new Map();
	const forced = new Set();
	pool.forEach((c, k) => { if (c.dc && c.ch > 0 && cfg.chromaDc) { start.set(k, cfg.chromaDc[c.ch - 1]); forced.add(k); } });
	const T = trainTables(rows, pool, { gainLevels: cfg.gainLevels, forced });
	// The sorted carrier lifts word w above word w-1 in steps of its top field's place value, which can push its end
	// past the limit; when that happens the word's range is shrunk by 3% and the allocation repeated.
	let alloc;
	if (pcm) {
		// chroma cosines get a fixed bit budget; the endpoints, the chroma fields and whole rows of node indices are then
		// packed into the words (a row stays inside one word so that the row function can extract its nodes)
		alloc = allocate(T, pool, { caps: [2 ** pcm.chromaBits], gainLevels: 1, start, maxLevels: cfg.maxLevels });
		const items = [{ lo: true, m: pcm.E }, { hi: true, m: pcm.E }];
		pool.forEach((c, k) => { if (alloc.levels[k] > 1) items.push({ k, m: alloc.levels[k] }); });
		for (let j = 0; j < ny; j++) items.push({ row: j, m: pcm.q ** nx });
		const packed = packWords(items, caps);
		if (!packed) throw new Error("pcm payload does not fit the words");
		alloc.words = packed.words;
		alloc.prod = packed.prod;
	} else for (let attempt = 0; ; attempt++) {
		alloc = allocate(T, pool, { caps, gainLevels: cfg.gainLevels, start, maxLevels: cfg.maxLevels, fixed: cfg.fixedLevels });
		let prev = 0;
		let bad = -1;
		alloc.words.forEach((list, w) => {
			const top = Math.max(...list.map((it) => it.m));
			const S = alloc.prod[w] / top;
			prev = cfg.carrier === "sorted" ? S * (Math.ceil(prev / S) + top) : alloc.prod[w];
			if (prev > ends[w] && bad < 0) bad = w;
		});
		if (bad < 0) break;
		if (attempt > 20 || cfg.fixedLevels) throw new Error(`word ${bad} does not fit below ${ends[bad]}`);
		caps[bad] = Math.floor(caps[bad] * 0.97);
	}
	const comps = [];
	pool.forEach((c, k) => {
		const nl = alloc.levels[k];
		if (nl < 2) return;
		const raw = Array.from(T.table(k, nl).lv, (v) => v * c.scale);
		const poly = polyFit(raw, cfg.dequant === "uniform" ? 1 : cfg.polyDeg).map((v) => sig(v, 4));
		// "tan": level = C + A*tan(B*index - D), which needs the index only once (no index parameter in the decoder)
		const tan = cfg.dequant === "tan" && nl > 2 ? tanFit(raw) : null;
		c.comp = comps.length;
		comps.push({ ...c, k, n: nl, gain: !c.dc && cfg.gainLevels > 1, poly, tan, table: Array.from({ length: nl }, (_, i) => (tan ? tan.C + tan.A * Math.tan(tan.B * i - tan.D) : polyEval(poly, i))) });
	});
	const gainPoly = cfg.gainLevels > 1 ? polyFit(T.gains, 3).map((v) => sig(v, 4)) : null;
	const gains = gainPoly ? Array.from({ length: cfg.gainLevels }, (_, i) => polyEval(gainPoly, i)) : [1];

	// ---- mean (control space): mean DCT coefficients folded into per-(u,v) constants ----------------
	const meanCtl = rnd.emptyControls();
	const meanCoef = [];
	for (let c = 0; c < 3; c++) basis.list.forEach(([u, v], d) => {
		const m = basis.mean[c * D + d];
		const coded = comps.find((x) => x.ch === c && x.u === u && x.v === v);
		const inGrid = c === 0 ? !pcm && u < nx && v < ny : u < cfg.chromaPool[0] && v < cfg.chromaPool[1];
		if (!inGrid || (!coded && Math.abs(m) < cfg.meanMin[c ? 1 : 0])) return;
		const M = coded ? coded.M : controlsOf(u, v);
		const psi = linImg(M);
		const value = sig(m * (dot(psi, dctImage(u, v, TW, TH)) / dot(psi, psi)), 4);
		if (!value) return;
		meanCoef.push({ ch: c, u, v, value });
		const ctl = meanCtl["Lab"[c]];
		for (let j = 0; j < ctl.length; j++) ctl[j] += value * M[j];
	});

	// ---- radix layout: field f lives in word w with m levels and place value S ------------------------
	// Sorted carrier: word w >= 1 is lifted above word w-1 by adding off*S of its top field (the decoder subtracts
	// `off` from the top index), so that the list is ascending and min()/clamp()/max() return the words in order.
	const fields = [];
	const wordInfo = [];
	let prevEnd = 0;
	let gainField = -1;
	const pcmInfo = pcm ? { lo: -1, hi: -1, node: new Int32Array(n), rows: [] } : null;
	alloc.words.forEach((list, w) => {
		let place = 1;
		const sorted = [...list].sort((a, b) => a.m - b.m || (a.gain ? -1 : b.gain ? 1 : (a.k ?? a.row ?? 0) - (b.k ?? b.row ?? 0)));
		sorted.forEach((it, i) => {
			const top = i === sorted.length - 1;
			if (it.row != null) {
				// a row of node indices: node i of the row has place value place * q^i
				pcmInfo.rows[it.row] = { w, S: place };
				for (let x = 0; x < nx; x++) { pcmInfo.node[it.row * nx + x] = fields.length; fields.push({ name: `P${x},${it.row}`, m: pcm.q, S: place * pcm.q ** x, w, top: false, off: 0 }); }
				place *= it.m;
				if (top) { prevEnd = place; wordInfo.push({ product: place, end: place }); }
				return;
			}
			const f = { name: it.gain ? "gain" : it.lo ? "lo" : it.hi ? "hi" : pool[it.k].id, m: it.m, S: place, w, top, off: 0 };
			if (it.gain) gainField = fields.length;
			else if (it.lo) pcmInfo.lo = fields.length;
			else if (it.hi) pcmInfo.hi = fields.length;
			else comps[pool[it.k].comp].field = fields.length;
			if (top && cfg.carrier === "sorted" && w > 0) f.off = Math.ceil(prevEnd / place);
			fields.push(f);
			place *= it.m;
			if (top) { prevEnd = cfg.carrier === "sorted" ? f.S * (f.off + f.m) : place; wordInfo.push({ product: place, end: prevEnd }); }
		});
	});
	wordInfo.forEach((wi, w) => { if (wi.end > ends[w]) throw new Error(`word ${w} range ${wi.end} exceeds ${ends[w]}`); });
	if (cfg.carrier === "sorted" && caps.length > 3) throw new Error("the sorted carrier holds at most 3 numbers");
	const bits = wordInfo.reduce((a, wi) => a + Math.log2(wi.product), 0);

	// ---- JS model of the decoder --------------------------------------------------------------------
	const F = fields.length;
	const pack = (idx) => {
		const out = caps.map(() => 0n);
		fields.forEach((f, i) => { out[f.w] += BigInt(idx[i] + f.off) * BigInt(f.S); });
		return out.map(Number);
	};
	const unpack = (words) => fields.map((f) => (f.top ? Math.floor(words[f.w] / f.S) - f.off : Math.floor(words[f.w] / f.S) % f.m));
	const wrap = (idx) => ({ attrs: { [cfg.attr]: cfg.carrier === "fn" ? `--${cfg.fn}(${pack(idx).join(",")})` : pack(idx).join(",") } });
	const controls = (idx, ctl = rnd.emptyControls()) => {
		ctl.L.set(meanCtl.L); ctl.a.set(meanCtl.a); ctl.b.set(meanCtl.b);
		const g = gainField >= 0 ? gains[idx[gainField]] : 1;
		for (const c of comps) {
			const v = (c.gain ? g : 1) * c.table[idx[c.field]];
			const t = ctl["Lab"[c.ch]];
			const M = c.M;
			for (let j = 0; j < t.length; j++) t[j] += v * M[j];
		}
		if (pcm) {
			const lo = idx[pcmInfo.lo] / (pcm.E - 1);
			const d = (idx[pcmInfo.hi] / (pcm.E - 1) - lo) / (pcm.q - 1);
			for (let k = 0; k < n; k++) ctl.L[k] = lo + d * idx[pcmInfo.node[k]];
		}
		return ctl;
	};
	const scratchCtl = rnd.emptyControls();
	const render = (idx, w, h, out = new Float64Array(3 * w * h)) => rnd.render(controls(idx, scratchCtl), w, h, out);

	// ---- encoder: linear-model coordinate descent, then exact-model refinement --------------------
	const builtCache = new Map();
	const linearModel = (w, h) => {
		const key = `${w}x${h}`;
		if (builtCache.has(key)) return builtCache.get(key);
		const P = w * h;
		const lin = rnd.linear(w, h);
		const plane = (M, ch) => { const v = new Float64Array(3 * P); v.set(rnd.linearImage(M, lin), ch * P); return v; };
		const mean = new Float64Array(3 * P);
		for (let c = 0; c < 3; c++) mean.set(rnd.linearImage(meanCtl["Lab"[c]], lin), c * P);
		const built = { K: comps.length, Phi: comps.map((c) => plane(c.M, c.ch)), mean, P, planes: comps.map((c) => [c.ch]) };
		builtCache.set(key, built);
		return built;
	};
	const compOfField = fields.map((_, f) => comps.find((c) => c.field === f) ?? null);
	function encodeLab(target, w, h, { refine = cfg.refine } = {}) {
		if (pcm) return encodePcm(target, w, h, refine);
		const built = linearModel(w, h);
		const starts = gains.map((g, gi) => {
			const levels = comps.map((c) => Float64Array.from(c.table, (v) => (c.gain ? v * g : v)));
			const e = encodeQuant(built, target, levels, { mode: "cd1" });
			return { cost: e.cost, idx: e.idx, gi };
		}).sort((a, b) => a.cost - b.cost);
		const out = new Float64Array(3 * w * h);
		const scratch = new Float64Array(3 * w * h);
		const ctl = rnd.emptyControls();
		let best = null;
		for (const st of starts.slice(0, refine ? cfg.refineStarts : 1)) {
			const idx = new Int32Array(F);
			if (gainField >= 0) idx[gainField] = st.gi;
			comps.forEach((c, k) => { idx[c.field] = st.idx[k]; });
			controls(idx, ctl);
			const costOf = () => meanDist(target, rnd.render(ctl, w, h, out), scratch);
			let cost = costOf();
			if (refine) {
				for (let sweep = 0; sweep < 6; sweep++) {
					let changed = false;
					for (let f = 0; f < F; f++) {
						const m = fields[f].m;
						const c = compOfField[f];
						const cur = idx[f];
						let keep = cur;
						const lo = m <= 6 ? 0 : Math.max(0, cur - 2);
						const hi = m <= 6 ? m - 1 : Math.min(m - 1, cur + 2);
						for (let q = lo; q <= hi; q++) {
							if (q === cur) continue;
							if (c) {
								// incremental: move the controls from the kept level to level q
								const d = (c.gain ? gains[idx[gainField]] : 1) * (c.table[q] - c.table[keep]);
								const t = ctl["Lab"[c.ch]];
								const M = c.M;
								for (let j = 0; j < t.length; j++) t[j] += d * M[j];
								const e = costOf();
								if (e < cost - 1e-9) { cost = e; keep = q; }
								else for (let j = 0; j < t.length; j++) t[j] -= d * M[j];
							} else {
								idx[f] = q;
								controls(idx, ctl);
								const e = costOf();
								if (e < cost - 1e-9) { cost = e; keep = q; }
							}
						}
						idx[f] = keep;
						if (!c) controls(idx, ctl);
						if (keep !== cur) changed = true;
					}
					if (!changed) break;
				}
			}
			if (!best || cost < best.cost) best = { idx, cost, linearCost: st.cost };
		}
		return best;
	}

	// pcm: chroma from the linear model, node indices from the least-squares node lightness, then coordinate descent
	// over every field on the exact decoder model
	function encodePcm(target, w, h, refine) {
		const P = w * h;
		const built = linearModel(w, h);
		const e0 = encodeQuant(built, target, comps.map((c) => Float64Array.from(c.table)), { mode: "cd1" });
		const idx = new Int32Array(F);
		comps.forEach((c, k) => { idx[c.field] = e0.idx[k]; });
		const ideal = lsq(rnd.linear(w, h), target.subarray(0, P), 1e-6);
		const cl = (v, m) => Math.max(0, Math.min(m - 1, Math.round(v)));
		const lo = cl(Math.min(...ideal) * (pcm.E - 1), pcm.E);
		const hi = cl(Math.max(...ideal) * (pcm.E - 1), pcm.E);
		idx[pcmInfo.lo] = lo;
		idx[pcmInfo.hi] = hi;
		for (let k = 0; k < n; k++) idx[pcmInfo.node[k]] = cl(((ideal[k] * (pcm.E - 1) - lo) / Math.max(1, hi - lo)) * (pcm.q - 1), pcm.q);
		const out = new Float64Array(3 * P);
		const scratch = new Float64Array(3 * P);
		const ctl = rnd.emptyControls();
		const costOf = () => meanDist(target, rnd.render(controls(idx, ctl), w, h, out), scratch);
		let cost = costOf();
		const linearCost = cost;
		for (let sweep = 0; refine && sweep < 8; sweep++) {
			let changed = false;
			for (let f = 0; f < F; f++) {
				const m = fields[f].m;
				const cur = idx[f];
				let keep = cur;
				for (let q = m <= 8 ? 0 : Math.max(0, cur - 2); q <= (m <= 8 ? m - 1 : Math.min(m - 1, cur + 2)); q++) {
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
		return { idx, cost, linearCost };
	}

	// ---- CSS ------------------------------------------------------------------------------------
	const css = emitCss({ cfg, rnd, comps, fields, gainPoly, gainField, meanCoef, nx, ny, sepTables, words: caps.length, pcm, pcmInfo });

	// ---- harness encode() with a disk cache -------------------------------------------------------
	const hash = createHash("sha1").update(JSON.stringify({ cfg, VERSION, css })).digest("hex").slice(0, 12);
	const cacheDir = join(CACHE, `enc-${hash}`);
	async function encode(imagePath) {
		const file = join(cacheDir, `${createHash("sha1").update(imagePath).digest("hex").slice(0, 16)}.json`);
		if (existsSync(file)) return wrap(JSON.parse(readFileSync(file, "utf8")).idx);
		const img = await prepareImage(imagePath);
		const e = encodeLab(img.lab32, img.w32, img.h32);
		if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
		writeFileSync(file, JSON.stringify({ idx: Array.from(e.idx), cost: e.cost }));
		return wrap(e.idx);
	}

	const layout = alloc.words.map((_, w) => `word ${w}: ${fields.filter((f) => f.w === w).map((f) => `${f.name}:${f.m}`).join(" ")} (${Math.log2(wordInfo[w].product).toFixed(2)} bits, end ${wordInfo[w].end})`).join("\n");
	return { cfg, css, comps, fields, gains, bits, layout, wordInfo, meanCtl, rnd, pack, unpack, wrap, controls, render, encodeLab, encode, linearModel };
}

/** Least-squares fit of table[i] ~ C + A*tan(B*i - D), constants rounded the way they are printed. */
export function tanFit(table) {
	const n = table.length;
	const solve = (B, D) => {
		// linear least squares for A, C
		let st = 0, stt = 0, sy = 0, sty = 0;
		for (let i = 0; i < n; i++) { const t = Math.tan(B * i - D); st += t; stt += t * t; sy += table[i]; sty += t * table[i]; }
		const det = n * stt - st * st;
		if (Math.abs(det) < 1e-12) return null;
		const A = (n * sty - st * sy) / det;
		const C = (sy - A * st) / n;
		let err = 0;
		for (let i = 0; i < n; i++) err += (C + A * Math.tan(B * i - D) - table[i]) ** 2;
		return { A, B, C, D, err };
	};
	let best = null;
	const lim = 1.5; // |B*i - D| stays below this (tan pole at pi/2)
	const consider = (B, D) => { if (B <= 0 || Math.abs(D) > lim || Math.abs(B * (n - 1) - D) > lim) return; const r = solve(B, D); if (r && (!best || r.err < best.err)) best = r; };
	for (let a = 1; a <= 60; a++) for (let c = 0; c <= 40; c++) { const B = ((2 * lim) / (n - 1)) * (a / 60); const span = B * (n - 1); consider(B, -lim + span + (c / 40) * (2 * lim - span)); }
	for (let step = 0.02; step > 1e-6; step /= 2) for (let it = 0; it < 20; it++) { const b0 = best; for (const [dB, dD] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) consider(b0.B * (1 + dB * step), b0.D + dD * step); if (best === b0) break; }
	return { A: sig(best.A, 4), B: sig(best.B, 5), C: sig(best.C, 4), D: sig(best.D, 5) };
}

/**
 * Word ranges from decimal lengths. "fn": word j is below 10^digits[j]. "sorted": the words are ascending, word j is
 * below 10^digits[j], so its own range is what is left above the previous word's end (equal lengths share evenly);
 * 1.5% is kept free because a word is lifted in steps of its top field's place value.
 */
export function capsFromDigits(digits, carrier) {
	const end = (d) => Math.min(10 ** d, 2 ** 53);
	if (carrier === "fn") return digits.map(end);
	const caps = [];
	let prev = 0;
	for (let j = 0; j < digits.length; ) {
		let k = j;
		while (k < digits.length && digits[k] === digits[j]) k++;
		const each = Math.floor(((end(digits[j]) - prev) / (k - j)) * 0.985);
		for (; j < k; j++) caps.push(each);
		prev = end(digits[k - 1]);
	}
	return caps;
}

// ===============================================================================================
// Renderers. Controls: one Oklab triple per node (row-major, k = j*nx + i), plus a base colour for blobs.

function cellRenderer(cfg) {
	const [nx, ny] = cfg.nodes;
	const n = nx * ny;
	const kCache = new Map();
	const kern = (w, h) => {
		const key = `${w}x${h}`;
		if (!kCache.has(key)) kCache.set(key, { kx: cellKernels(nx, w, cfg.sigma), ky: cellKernels(ny, h, cfg.sigma) });
		return kCache.get(key);
	};
	const rgb = new Float64Array(3 * n);
	let tmp = new Float64Array(0);
	return {
		kind: "cells",
		nCtl: n,
		hasBase: false,
		emptyControls: () => ({ L: new Float64Array(n), a: new Float64Array(n), b: new Float64Array(n) }),
		/** the kernel is separable, so each axis is fitted on its own: PX[u] = least-squares cell values for cos(pi u x) */
		sepTables: () => {
			const fit = (m) => {
				const k = cellKernels(m, 480, cfg.sigma);
				return Array.from({ length: m }, (_, u) => {
					if (!u) return new Float64Array(m).fill(1);
					const t = Float64Array.from(lsq(k, cosSamples(u, 480), 1e-9), r4);
					// exact mirror symmetry after rounding: t[m-1-i] = (-1)^u t[i]
					for (let i = 0; i < m >> 1; i++) t[m - 1 - i] = u % 2 ? -t[i] : t[i];
					if (m % 2 && u % 2) t[m >> 1] = 0;
					return t;
				});
			};
			return { PX: fit(nx), PY: fit(ny) };
		},
		linear: (w, h) => {
			const { kx, ky } = kern(w, h);
			const W = [];
			for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const o = new Float64Array(w * h); for (let y = 0; y < h; y++) { const a = ky[j][y]; if (a) for (let x = 0; x < w; x++) o[y * w + x] = a * kx[i][x]; } W.push(o); }
			return W;
		},
		linearImage: (M, W) => {
			const img = new Float64Array(W[0].length);
			for (let j = 0; j < n; j++) { const m = M[j]; if (!m) continue; const wj = W[j]; for (let p = 0; p < img.length; p++) img[p] += m * wj[p]; }
			return img;
		},
		render: (ctl, w, h, out) => {
			const { kx, ky } = kern(w, h);
			for (let j = 0; j < n; j++) oklabToSrgb(ctl.L[j], ctl.a[j], ctl.b[j], rgb, 3 * j);
			if (tmp.length < 3 * ny * w) tmp = new Float64Array(3 * ny * w);
			tmp.fill(0, 0, 3 * ny * w);
			for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
				const k = kx[i];
				const r = rgb[3 * (j * nx + i)], g = rgb[3 * (j * nx + i) + 1], b = rgb[3 * (j * nx + i) + 2];
				for (let x = 0; x < w; x++) { const a = k[x]; if (a < 1e-6) continue; const o = 3 * (j * w + x); tmp[o] += a * r; tmp[o + 1] += a * g; tmp[o + 2] += a * b; }
			}
			out.fill(0);
			for (let j = 0; j < ny; j++) {
				const k = ky[j];
				for (let y = 0; y < h; y++) {
					const a = k[y];
					if (a < 1e-6) continue;
					const o = 3 * y * w, s = 3 * j * w;
					for (let x = 0; x < 3 * w; x++) out[o + x] += a * tmp[s + x];
				}
			}
			return out;
		},
	};
}

function blobRenderer(cfg) {
	const [nx, ny] = cfg.nodes;
	const n = nx * ny;
	const Ry = cfg.Ry ?? cfg.R;
	// stacking order (first = on top): the order in which the strip functions emit their layers
	const stack = [];
	if (cfg.order === "cols") for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) stack.push(j * nx + i);
	else for (let k = 0; k < n; k++) stack.push(k);
	const wCache = new Map();
	const weights = (w, h) => {
		const key = `${w}x${h}`;
		if (wCache.has(key)) return wCache.get(key);
		const P = w * h;
		const W = Array.from({ length: n + 1 }, () => new Float64Array(P));
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const p = y * w + x;
			let through = 1;
			for (const k of stack) {
				const d = Math.hypot(((x + 0.5) / w - ((k % nx) + 0.5) / nx) / (cfg.R / nx), ((y + 0.5) / h - (Math.floor(k / nx) + 0.5) / ny) / (Ry / ny));
				const alpha = d >= 1 ? 0 : 1 - d;
				W[k][p] = through * alpha;
				through *= 1 - alpha;
			}
			W[n][p] = through;
		}
		W.sparse = sparsify(W);
		wCache.set(key, W);
		return W;
	};
	const rgb = new Float64Array(3 * (n + 1));
	return {
		kind: "blobs",
		nCtl: n + 1,
		hasBase: true,
		emptyControls: () => ({ L: new Float64Array(n + 1), a: new Float64Array(n + 1), b: new Float64Array(n + 1) }),
		/** ALS refit of the separable tables against the rendered blobs (see tclow), weighted by training variance */
		sepTables: (c, W, w, h) => {
			const PX = Array.from({ length: nx }, (_, u) => Float64Array.from(cosSamples(u, nx), r4));
			const PY = Array.from({ length: ny }, (_, v) => Float64Array.from(cosSamples(v, ny), r4));
			if (!c.sepFit) return { PX, PY };
			const P = w * h;
			const wt = (u, v) => Math.sqrt(basis.dctVar[0][basis.list.findIndex(([a, b]) => a === u && b === v)]);
			const colImg = (i, qv) => { const o = new Float64Array(P); for (let j = 0; j < ny; j++) { const m = qv[j]; const wj = W[j * nx + i]; for (let p = 0; p < P; p++) o[p] += m * wj[p]; } return o; };
			const rowImg = (j, pu) => { const o = new Float64Array(P); for (let i = 0; i < nx; i++) { const m = pu[i]; const wj = W[j * nx + i]; for (let p = 0; p < P; p++) o[p] += m * wj[p]; } return o; };
			const wb = W[n];
			for (let it = 0; it < c.sepFit; it++) {
				for (let u = 1; u < nx; u++) {
					const G = Array.from({ length: nx }, () => new Float64Array(P * ny));
					const t = new Float64Array(P * ny);
					for (let v = 0; v < ny; v++) {
						const s = wt(u, v);
						const f = dctImage(u, v, w, h);
						for (let p = 0; p < P; p++) t[v * P + p] = s * f[p];
						for (let i = 0; i < nx; i++) { const g = colImg(i, PY[v]); for (let p = 0; p < P; p++) G[i][v * P + p] = s * g[p]; }
					}
					PX[u] = Float64Array.from(lsq(G, t, 1e-9), r4);
				}
				for (let v = 1; v < ny; v++) {
					const G = Array.from({ length: ny }, () => new Float64Array(P * nx));
					const t = new Float64Array(P * nx);
					for (let u = 0; u < nx; u++) {
						const s = wt(u, v);
						const f = dctImage(u, v, w, h);
						for (let p = 0; p < P; p++) t[u * P + p] = s * (u === 0 && v === 0 ? f[p] - wb[p] : f[p]);
						for (let j = 0; j < ny; j++) { const g = rowImg(j, PX[u]); for (let p = 0; p < P; p++) G[j][u * P + p] = s * g[p]; }
					}
					PY[v] = Float64Array.from(lsq(G, t, 1e-9), r4);
				}
			}
			return { PX, PY };
		},
		linear: weights,
		linearImage: (M, W) => {
			const img = new Float64Array(W[0].length);
			for (let j = 0; j <= n; j++) { const m = M[j]; if (!m) continue; const s = W.sparse[j]; for (let q = 0; q < s.p.length; q++) img[s.p[q]] += m * s.w[q]; }
			return img;
		},
		render: (ctl, w, h, out) => {
			const W = weights(w, h);
			for (let j = 0; j <= n; j++) oklabToSrgb(ctl.L[j], ctl.a[j], ctl.b[j], rgb, 3 * j);
			out.fill(0);
			for (let j = 0; j <= n; j++) {
				const s = W.sparse[j];
				const r = rgb[3 * j], g = rgb[3 * j + 1], b = rgb[3 * j + 2];
				const ps = s.p, ws = s.w;
				for (let q = 0; q < ps.length; q++) { const o = 3 * ps[q]; const x = ws[q]; out[o] += x * r; out[o + 1] += x * g; out[o + 2] += x * b; }
			}
			return out;
		},
	};
}

// ===============================================================================================
// CSS emission

function emitCss({ cfg, rnd, comps, fields, gainPoly, gainField, meanCoef, nx, ny, sepTables, words, pcm, pcmInfo }) {
	// outer parameter names: letters only (strip-function names are letter + digit, so the two never collide)
	const reserved = new Set(["n", "g", "s", "c", "d", "q"]);
	const letters = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"];
	const names = [...letters.filter((c) => !reserved.has(c)), ...letters.flatMap((a) => letters.map((b) => a + b))];
	let next = 0;
	const fresh = () => `--${names[next++]}`;
	const params = [];
	const word = (w) => `var(--n${w})`;
	const field = (f) => {
		if (f.top) { const x = f.S === 1 ? word(f.w) : `round(down,${word(f.w)}/${f.S})`; return f.off ? `(${x} - ${f.off})` : x; }
		return f.S === 1 ? `mod(${word(f.w)},${f.m})` : `mod(round(down,${word(f.w)}/${f.S}),${f.m})`;
	};
	const horner = (p, x) => {
		let s = num(p[p.length - 1]);
		for (let e = p.length - 2; e >= 0; e--) s = `${num(p[e])} + ${x}*${e === p.length - 2 ? s : `(${s})`}`;
		return s;
	};
	const levelExpr = (poly, f, tan = null, fold = 0) => {
		let x = field(f);
		if (tan) return `${num(sig(tan.C + fold, 4))} + ${num(tan.A)}*tan(${x}*${num(tan.B)} - ${num(tan.D)})`;
		if (poly.length > 2) { const name = fresh(); params.push(`${name} <number>:${x.startsWith("(") ? `calc${x}` : x}`); x = `var(${name})`; }
		return horner(poly, x);
	};
	if (gainField >= 0) params.push(`--g <number>:calc(${levelExpr(gainPoly, fields[gainField])})`);
	const meanOf = (c) => meanCoef.find((m) => m.ch === c.ch && m.u === c.u && m.v === c.v)?.value ?? 0;
	for (const c of comps) {
		const m = meanOf(c);
		const e = levelExpr([sig(c.poly[0] + (c.gain ? 0 : m), 4), ...c.poly.slice(1)], fields[c.field], c.tan, c.gain ? 0 : m);
		c.var = fresh();
		params.push(`${c.var} <number>:calc(${c.gain ? `${m ? `${num(m)} + ` : ""}var(--g)*(${e})` : e})`);
	}
	const sum = (terms) => {
		// terms: [coefficient, css factor or null]; constants are merged and printed with 4 significant digits
		const konst = sig(terms.filter(([, x]) => x == null).reduce((a, [k]) => a + k, 0), 4);
		terms = [...terms.filter(([, x]) => x != null), [konst, null]];
		const parts = terms.filter(([k]) => k !== 0).map(([k, x]) => (x == null ? num(k) : k === 1 ? x : k === -1 ? `-1*${x}` : `${x}*${num(k)}`));
		if (!parts.length) return "0";
		return parts.length === 1 && !/[*+ ]/.test(parts[0]) ? parts[0] : `calc(${parts.join(" + ")})`;
	};
	// every cosine term of every channel: a coded value (css) or a mean-only constant (value)
	const all = [...comps.map((c) => ({ ch: c.ch, u: c.u, v: c.v, css: `var(${c.var})` })), ...meanCoef.filter((m) => !comps.some((c) => c.ch === m.ch && c.u === m.u && c.v === m.v)).map((m) => ({ ...m, css: null }))];
	// axis roles: a = frequency along the strip index (first transform, typed parameters of the strip function),
	// b = frequency along the nodes of a strip (second transform, the per-node sum)
	const cols = cfg.order === "cols";
	const PF = cols ? sepTables.PX : sepTables.PY;
	const PS = cols ? sepTables.PY : sepTables.PX;
	const nF = cols ? nx : ny;
	const nS = cols ? ny : nx;
	for (const t of all) { t.a = cols ? t.u : t.v; t.b = cols ? t.v : t.u; }
	const maxA = Math.max(0, ...all.map((t) => t.a));
	const stripParams = ["--s"];
	if (pcm) {
		// endpoints as typed parameters of the outer function; the row function gets its word and the row's place value
		params.push(`--lo <number>:calc(${field(fields[pcmInfo.lo])}/${pcm.E - 1})`, `--dd <number>:calc((${field(fields[pcmInfo.hi])}/${pcm.E - 1} - var(--lo))/${pcm.q - 1})`);
		stripParams.push("--w", "--p");
	}
	for (let a = 1; a <= maxA; a++) stripParams.push(`--q${a}`);
	const mirrorParams = [];
	const nodeExpr = []; // per channel: (k) => css expression of the channel at node k of the strip
	for (let ch = 0; ch < 3; ch++) {
		if (pcm && ch === 0) { nodeExpr.push((k) => `calc(var(--lo) + var(--dd)*mod(round(down,var(--w)/${k ? `(var(--p)*${pcm.q ** k})` : "var(--p)"}),${pcm.q}))`); continue; }
		const terms = all.filter((t) => t.ch === ch);
		const bs = [...new Set(terms.map((t) => t.b))].sort((x, y) => x - y);
		if (!terms.some((t) => t.a > 0)) {
			// the channel does not vary along the strip index: one value per node position, computed once in the outer function
			if (bs.length <= 1 && (bs[0] ?? 0) === 0) { const e = sum(terms.map((t) => (t.css ? [1, t.css] : [t.value, null]))); nodeExpr.push(() => e); continue; }
			const outer = [];
			for (let k = 0; k < nS; k++) {
				const name = `--${"lab"[ch]}${k}`;
				const e = sum(terms.map((t) => (t.css ? [PS[t.b][k], t.css] : [PS[t.b][k] * t.value, null])));
				params.push(`${name} <number>:${e.startsWith("calc") ? e : `calc(${e})`}`);
				outer.push(`var(${name})`);
			}
			nodeExpr.push((k) => outer[k]);
			continue;
		}
		const refs = new Map(); // b -> [css or null, constant]
		for (const b of bs) {
			const ts = terms.filter((t) => t.b === b).sort((x, y) => x.a - y.a);
			if (ts.length === 1 && ts[0].a === 0) { refs.set(b, ts[0].css ? [ts[0].css, 1] : [null, ts[0].value]); continue; }
			const name = `--${"LAB"[ch]}${b}`;
			stripParams.push(`${name} <number>:calc(${ts.map((t) => { const k = t.css ?? num(t.value); return t.a ? `${k}*var(--q${t.a})` : k; }).join(" + ")})`);
			refs.set(b, [`var(${name})`, 1]);
		}
		const part = (k, parity) => sum(bs.filter((b) => parity < 0 || b % 2 === parity).map((b) => { const [x, c] = refs.get(b); return x ? [PS[b][k], x] : [PS[b][k] * c, null]; }));
		if (cfg.mirror && ch === 0 && rnd.kind === "cells" && bs.some((b) => b % 2) && bs.filter((b) => b % 2 === 0).length > 1) {
			// the kernel is symmetric, so nodes k and nS-1-k share the even-b and the odd-b half of their sums
			const half = Math.floor(nS / 2);
			for (let k = 0; k < half; k++) for (const parity of [0, 1]) { const e = part(k, parity); mirrorParams.push(`--${"EO"[parity]}${k} <number>:${e.startsWith("calc") ? e : `calc(${e})`}`); }
			nodeExpr.push((k) => (k < half ? `calc(var(--E${k}) + var(--O${k}))` : nS % 2 && k === half ? part(k, -1) : `calc(var(--E${nS - 1 - k}) - var(--O${nS - 1 - k}))`));
		} else nodeExpr.push((k) => part(k, -1));
	}
	const cells = rnd.kind === "cells";
	const colour = (k) => (cfg.dbg === "constnodes" ? "#789c" : cfg.dbg === "lumaonly" ? `oklab(${nodeExpr[0](k)} 0 0/.8)` : `oklab(${nodeExpr[0](k)} ${nodeExpr[1](k)} ${nodeExpr[2](k)}${cells ? `/${num(cfg.alpha)}` : ""})`);
	const typed = [];
	const colourOf = (k) => {
		if (!cfg.typedNodes) return colour(k);
		typed.push(`--N${k} <color>:${colour(k)}`);
		return `var(--N${k})`;
	};
	let body;
	let tail;
	let stripPos = (f) => pct(nF > 1 ? f / (nF - 1) : 0);
	if (cells) {
		// one hard-stop gradient per strip, each in its own background tile
		const stops = Array.from({ length: nS }, (_, k) => `${colourOf(k)}${k ? " 0" : ""}${k < nS - 1 ? ` ${pct((k + 1) / nS)}` : ""}`);
		body = cols ? `linear-gradient(${stops.join(",")}) var(--s) 0` : `linear-gradient(90deg,${stops.join(",")}) 0 var(--s)`;
		// Tiles are 1px wider than a strip so that pixel snapping can never leave a gap between two strips; where two
		// strips overlap the alpha is 1-(1-alpha)^2, so the filter's key threshold sits just above that value.
		// Chromium snaps a tile's origin to a device pixel but keeps its fractional size, so tile f is placed one
		// pixel early (except the first) and made 1.5px larger: every strip is covered whatever the rounding does.
		const key = 1 - (1 - cfg.alpha) ** 2 + 0.01;
		const size = (m) => `calc(${pct(1 / m)} + 1.5px)`;
		stripPos = (f) => (f ? `calc(${pct(f / (nF - 1))} + ${num(r4((1.5 * f) / (nF - 1) - 1))}px)` : "0");
		tail = `;background-size:${cols ? `${size(nx)} 100%` : `100% ${size(ny)}`};background-repeat:no-repeat;filter:${keyFilterUrl(cfg.sigma / nx, cfg.sigma / ny, { slope: r4(1 / (1 - key)), intercept: -r4(key / (1 - key)) })}`;
	} else {
		const tw = (2 * cfg.R) / nx;
		const th = (2 * (cfg.Ry ?? cfg.R)) / ny;
		const posX = (i) => pct(((i + 0.5) / nx - tw / 2) / (1 - tw));
		const posY = (j) => pct(((j + 0.5) / ny - th / 2) / (1 - th));
		body = Array.from({ length: nS }, (_, k) => `radial-gradient(closest-side,${colourOf(k)},#0000) ${cols ? `var(--s) ${posY(k)}` : `${posX(k)} var(--s)`}`).join(",");
		tail = `;background-size:${pct(tw)} ${pct(th)};background-repeat:no-repeat`;
		stripPos = (f) => (cols ? posX(f) : posY(f));
	}
	const strip = `@function --c(${[...stripParams, ...mirrorParams, ...typed].join(",")}){result:${body}}`;
	const calls = [];
	for (let f = 0; f < nF; f++) {
		const args = [stripPos(f)];
		if (pcm) args.push(`var(--n${pcmInfo.rows[f].w})`, String(pcmInfo.rows[f].S));
		for (let a = 1; a <= maxA; a++) args.push(num(PF[a][f]));
		calls.push(`--c(${args.join(",")})`);
	}
	let result = cfg.dbg === "noresult" ? "#789" : cfg.dbg === "useall" ? `oklab(calc((${comps.map((c) => `var(${c.var})`).join(" + ")})/99) 0 0)` : calls.join(",");
	if (rnd.hasBase) {
		const dc = (ch) => sum(all.filter((t) => t.ch === ch && t.u === 0 && t.v === 0).map((t) => (t.css ? [1, t.css] : [t.value, null])));
		result += `,oklab(${dc(0)} ${dc(1)} ${dc(2)})`;
	}
	const sel = `[${cfg.attr}]`;
	if (cfg.carrier === "fn") {
		const head = Array.from({ length: words }, (_, w) => `--n${w}`);
		return `${strip}@function --${cfg.fn}(${[...head, ...params].join(",")}){result:${result}}${sel}{background:attr(${cfg.attr} type(*))${tail}}`;
	}
	const split = words === 1 ? ["var(--n)"] : words === 2 ? ["min(var(--n))", "max(var(--n))"] : ["min(var(--n))", "clamp(var(--n))", "max(var(--n))"];
	const head = ["--n", ...split.map((e, w) => `--n${w}:${e}`)];
	return `${strip}@function --d(${[...head, ...params].join(",")}){result:${result}}${sel}{background:--d(attr(${cfg.attr} type(*)))${tail}}`;
}

// ===============================================================================================
// CLI

if (import.meta.main) {
	const { configs } = await import("./configs.mjs");
	const name = process.argv[2];
	if (!configs[name]) {
		console.log(`usage: bun bench/lab/tchigh/gen.mjs <config> [--css]\nconfigs: ${Object.keys(configs).join(", ")}`);
		process.exit(1);
	}
	const codec = await build(configs[name]);
	console.log(`${name}: ${codec.bits.toFixed(1)} bits, ${codec.comps.length} components\n${codec.layout}`);
	console.log(`css ${codec.css.length} B raw, ${brotliCompressSync(Buffer.from(codec.css)).length} B brotli`);
	if (process.argv.includes("--css")) console.log(codec.css);
}
