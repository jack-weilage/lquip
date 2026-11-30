// "prog": a scalable (embedded) variant of the tclow DCT codec. ONE stylesheet decodes numbers of any length:
// the payload is a mixed-radix number whose digits are ordered by importance (low place value = most important),
// and every digit is stored relative to its "centre" value, so a missing high digit decodes to the neutral level.
// A shorter number is therefore a valid, coarser description of the same picture, and the encoder picks the length
// per image by rate-distortion cost  dE + lambda * bytes.
//
//   <img l="7730123">            7 digits: base tier (coarse DC + first few cosines)
//   <img l="6113554078730123">   16 digits: everything
//
// Built by composition on bench/lab/tclow/gen.mjs (imported read-only): tclow builds the 53-bit DCT codec for a
// given level allocation (renderer, control tables, dequantisers, CSS); this file replaces the field packing:
//   idx_field = sum over the field's digits of  weight * mod(round(down, N / S_digit) + centre, radix)
// in the JS model and, by textual substitution of the field expressions, in the CSS.
//
//   bun bench/lab/critic/prog.mjs design     greedy importance order of the digits on the corpus (paste into VARIANTS)
//   bun bench/lab/critic/prog.mjs eval       model-side rate-distortion table on the corpus (no browser)
//   bun bench/lab/critic/prog.mjs css        print the stylesheet and its size
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync } from "node:zlib";
import { loadCorpus, prepareImage } from "../codec/lib.mjs";
import { build } from "../tclow/gen.mjs";
import { basis, meanDist } from "../tclow/lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, "cache");
export const VERSION = 2;

// Level allocation (odd level counts for every AC field, so that each has an exact neutral level) and the
// coarse/fine splits. Keys are tclow field ids ("L0,1" = luma cosine u=0, v=1).
export const VARIANTS = {
	// 52.9 bits, 8x6 blobs: same budget as lab-tclow-dct-d16
	p16: {
		nodes: [8, 6],
		// importance order of the digits found by `prog.mjs design` on the development corpus (low place value first)
		order: ["L0,0c", "a0,0", "b0,0", "L0,1c", "L1,0c", "L0,2c", "L2,0", "L0,2f", "L0,1f", "L0,3", "L1,0f", "L1,1", "L2,1", "L3,0", "L1,2", "L2,2", "L0,4", "L4,0", "b0,1", "L0,5", "gain", "L3,1", "L1,4", "L6,0", "L4,1", "L2,3", "L1,3", "L0,0f"],
		levels: { "L0,0": 20, "L0,1": 15, "L1,0": 9, "L0,2": 9, "L2,0": 7, "b0,1": 5, "L0,3": 5, "L1,1": 5, "L2,1": 3, "L0,4": 3, "L0,5": 3, "L1,2": 3, "L2,2": 3, "L4,0": 3, "L3,0": 3, "L1,3": 3, "L2,3": 3, "L4,1": 3, "L6,0": 3, "L3,1": 3, "L1,4": 3 },
		splits: { "L0,0": [10, 2], "L0,1": [5, 3], "L1,0": [3, 3], "L0,2": [3, 3] },
	},
	// same budget, chroma-heavier: finer a/b DC, three more chroma cosines, four fewer high luma cosines
	p16v: {
		nodes: [8, 6],
		// importance order of the digits found by `prog.mjs design` on the development corpus (low place value first)
		order: ["L0,0c", "a0,0", "b0,0", "L0,1c", "L1,0c", "L0,2c", "L2,0", "L0,2f", "L0,1f", "L0,3", "L1,0f", "L1,1", "L2,1", "L2,2", "L3,0", "L1,2", "L0,4", "L4,0", "L0,5", "b0,1", "gain", "L3,1", "a0,1", "L1,4", "b1,0", "a1,0", "L0,0f"],
		cfg: { chromaDc: [10, 11] },
		levels: { "L0,0": 20, "L0,1": 15, "L1,0": 9, "L0,2": 9, "L2,0": 7, "b0,1": 7, "a0,1": 3, "a1,0": 3, "b1,0": 3, "L0,3": 5, "L1,1": 5, "L2,1": 3, "L0,4": 3, "L0,5": 3, "L1,2": 3, "L2,2": 3, "L4,0": 3, "L3,0": 3, "L3,1": 3, "L1,4": 3 },
		splits: { "L0,0": [10, 2], "L0,1": [5, 3], "L1,0": [3, 3], "L0,2": [3, 3] },
	},
};

export async function buildProg(variant = "p16", { layout = null, attr = "l", cover = false } = {}) {
	const V = VARIANTS[variant];
	// pool order of tclow's build(): every allowed (channel, u, v) by training variance
	const probe = await build({ basis: "dct", digits: 16, nodes: V.nodes, attr, ...(V.cfg ?? {}) });
	const cfg = probe.cfg;
	const order = [];
	for (let c = 0; c < 3; c++) basis.list.forEach(([u, v], d) => order.push({ c, u, v, variance: basis.dctVar[c][d] }));
	order.sort((a, b) => b.variance - a.variance);
	const pool = order.filter((o) => probe.rnd.allows(o.c, o.u, o.v, cfg)).map((o) => `${"Lab"[o.c]}${o.u},${o.v}`);
	for (const id of Object.keys(V.levels)) if (!pool.includes(id)) throw new Error(`unknown component ${id}`);
	const fixedLevels = pool.map((id) => V.levels[id] ?? 1);
	const codec = await build({ basis: "dct", digits: 16, nodes: V.nodes, attr, fixedLevels, ...(V.cfg ?? {}) });
	const fields = codec.fields; // tclow fields: { name, m, S }
	const tableOf = (name) => (name === "gain" ? codec.gains.map((g) => Math.log(g)) : codec.comps.find((c) => c.id === name).table);

	// ---- digits ---------------------------------------------------------------------------------
	// each digit: { f (tclow field index), name, r (radix), w (weight inside the field index), c (centre) }
	const digits = [];
	fields.forEach((fld, f) => {
		const table = tableOf(fld.name);
		const isDc = /0,0$/.test(fld.name);
		// neutral index: level closest to zero (gain: closest to 1; DC fields: middle)
		let i0 = 0;
		table.forEach((v, i) => { if (Math.abs(v) < Math.abs(table[i0])) i0 = i; });
		if (isDc) i0 = Math.floor(fld.m / 2);
		const split = V.splits[fld.name];
		if (split) {
			const [mc, r] = split;
			if (mc * r !== fld.m) throw new Error(`bad split for ${fld.name}`);
			const cf = isDc ? Math.floor(r / 2) : i0 % r;
			digits.push({ f, name: `${fld.name}c`, r: mc, w: r, c: Math.floor(i0 / r), coarse: true });
			digits.push({ f, name: `${fld.name}f`, r, w: 1, c: cf, after: `${fld.name}c` });
		} else digits.push({ f, name: fld.name, r: fld.m, w: 1, c: i0 });
	});
	// importance order (low place value first): from the design step if present, else a hand-written default
	const names = layout ?? V.order ?? defaultOrder(digits);
	const ordered = names.map((n) => digits.find((d) => d.name === n));
	if (ordered.some((d) => !d) || ordered.length !== digits.length) throw new Error("layout does not match the digits");
	let place = 1;
	for (const d of ordered) { d.S = place; place *= d.r; }
	const total = place;
	if (total > 2 ** 53) throw new Error("layout exceeds 2^53");
	const D = ordered.length;

	// ---- model --------------------------------------------------------------------------------------
	const unpackDigits = (payload) => ordered.map((d) => Math.floor(payload / d.S) % d.r);
	const packDigits = (stored) => { let p = 0n; ordered.forEach((d, i) => { p += BigInt(stored[i]) * BigInt(d.S); }); return Number(p); };
	const idxOf = (stored, idx = new Int32Array(fields.length)) => {
		idx.fill(0);
		for (let i = 0; i < D; i++) { const d = ordered[i]; idx[d.f] += d.w * ((stored[i] + d.c) % d.r); }
		return idx;
	};
	const scratchIdx = new Int32Array(fields.length);
	const renderStored = (stored, w, h, out) => codec.renderIdx(idxOf(stored, scratchIdx), w, h, out);
	const render = (payload, w, h, out) => renderStored(unpackDigits(payload), w, h, out);
	// tclow field indices -> stored digits (to import tclow's own full-length solution)
	const storedOf = (idx) => ordered.map((d) => { const v = Math.floor(idx[d.f] / d.w) % d.r; return (v - d.c + d.r) % d.r; });

	// ---- CSS: substitute every field expression ---------------------------------------------------
	const top = fields.length - 1;
	let css = codec.css;
	const oldExpr = (fld, f) => (fld.S === 1 ? `mod(var(--n),${fld.m})` : f === top ? `round(down,var(--n)/${fld.S})` : `mod(round(down,var(--n)/${fld.S}),${fld.m})`);
	// longest patterns first, placeholders in between so that new text can never be matched as an old pattern
	fields.map((fld, f) => ({ f, text: oldExpr(fld, f) })).sort((a, b) => b.text.length - a.text.length).forEach(({ f, text }) => {
		const parts = css.split(text);
		if (parts.length !== 2) throw new Error(`field expression ${text} found ${parts.length - 1} times`);
		css = parts.join(`\u0001${f}\u0002`);
	});
	const digitExpr = (d) => {
		const q = d.S === 1 ? "var(--n)" : `round(down,var(--n)/${d.S})`;
		return `mod(${q}${d.c ? ` + ${d.c}` : ""},${d.r})`;
	};
	fields.forEach((_, f) => {
		const ds = ordered.filter((d) => d.f === f).sort((a, b) => b.w - a.w);
		const expr = ds.length === 1 ? digitExpr(ds[0]) : `calc(${ds.map((d) => (d.w === 1 ? digitExpr(d) : `${digitExpr(d)}*${d.w}`)).join(" + ")})`;
		css = css.replace(`\u0001${f}\u0002`, expr);
	});

	// ---- optional object-fit:cover awareness -----------------------------------------------------------
	// The placeholder is painted on a virtual canvas with the image's own aspect ratio (free: width/height attributes),
	// scaled to cover a box whose aspect ratio the site states once in its own CSS (--box: w/h, next to object-fit).
	// Blob tiles and their positions scale by kx/ky around the centre; without --box nothing changes (kx = ky = 1).
	if (cover) {
		const [nx, ny] = V.nodes;
		const tx = (2 * codec.cfg.R) / nx;
		const ty = (2 * (codec.cfg.Ry ?? codec.cfg.R)) / ny;
		const n4 = (v) => String(Math.round(v * 1e5) / 1e5);
		let i = 0;
		css = css.replace(/,#0000\) -?[\d.]+% var\(--y\)/g, () => `,#0000) var(--x${i++}) var(--y)`);
		if (i !== nx) throw new Error(`cover: expected ${nx} blob positions, found ${i}`);
		let j = 0;
		css = css.replace(/--r\(-?[\d.]+%,/g, () => `--r(var(--y${j++}),`);
		if (j !== ny) throw new Error(`cover: expected ${ny} rows, found ${j}`);
		const n5 = (v) => n4(v).replace(/^(-?)0\./, "$1.");
		const pos = (name, ax, c, t) => `${name} <percentage>:calc((.5 + ${n5(c - 0.5 - t / 2)}*var(--K${ax}))/var(--f${ax})*100%)`;
		const extra = [];
		for (let a = 0; a < nx; a++) extra.push(pos(`--x${a}`, "x", (a + 0.5) / nx, tx));
		for (let b = 0; b < ny; b++) extra.push(pos(`--y${b}`, "y", (b + 0.5) / ny, ty));
		const at = css.indexOf("){result:--r(var(--y0)");
		if (at < 0) throw new Error("cover: outer function not found");
		css = `${css.slice(0, at)},${extra.join(",")}${css.slice(at)}`;
		const pc = (v) => `${n4(v * 100)}%`;
		const sizeOld = `background-size:${pc(tx)} ${pc(ty)}`;
		if (!css.includes(sizeOld)) throw new Error(`cover: ${sizeOld} not found`);
		css = css.replace(sizeOld, `background-size:calc(${pc(tx)}*var(--Kx)) calc(${pc(ty)}*var(--Ky))`);
		// k = scale of the virtual canvas along an axis (1 = no crop). A percentage position divides by f = 1 - tile*k,
		// which is zero when a tile is exactly as large as the box (k = 2 with half-size tiles), so f is pushed out of
		// (-.02, .02): at worst a 2% scale error. K is the scale actually used. Without a crop f, K are exact.
		const axis = (ax, t, ratio) => `--k${ax}:max(1,${ratio});--e${ax}:calc(1 - ${n5(t)}*var(--k${ax}));--f${ax}:calc(var(--e${ax}) + clamp(0,(.02 - abs(var(--e${ax})))*1000000,1)*(-.02 - var(--e${ax})));--K${ax}:calc((1 - var(--f${ax}))/${n5(t)});`;
		// registered (typed) so that each is computed once per element instead of at every use
		css = `${["Kx", "Ky", "fx", "fy"].map((n) => `@property --${n}{syntax:"<number>";inherits:false;initial-value:1}`).join("")}${css}`;
		css = css.replace(`[${attr}]{`, `[${attr}]{--ri:calc(attr(width type(<number>),3)/attr(height type(<number>),2));${axis("x", tx, "var(--ri)/var(--box,var(--ri))")}${axis("y", ty, "var(--box,var(--ri))/var(--ri)")}`);
	}

	// ---- encoder: every truncation point, exact model ------------------------------------------------
	const bitsUpTo = ordered.map((_, i) => Math.log2(ordered[i].S * ordered[i].r));
	const Tmin = ordered.findIndex((d) => d.name === "b0,0" || d.name === "a0,0" || d.name === "L0,0c");
	const minDigits = Math.max(...["L0,0c", "a0,0", "b0,0"].map((n) => ordered.findIndex((d) => d.name === n))) + 1;
	function sweepAll(target, w, h, stored, T, out, scratch, cost) {
		for (let pass = 0; pass < 6; pass++) {
			let changed = false;
			for (let i = 0; i < T; i++) {
				const cur = stored[i];
				let keep = cur;
				for (let s = 0; s < ordered[i].r; s++) {
					if (s === cur) continue;
					stored[i] = s;
					const e = meanDist(target, renderStored(stored, w, h, out), scratch);
					if (e < cost - 1e-9) { cost = e; keep = s; }
				}
				stored[i] = keep;
				if (keep !== cur) changed = true;
			}
			if (!changed) break;
		}
		return cost;
	}
	/** Returns, for every prefix length T (number of digits kept), { T, stored, payload, cost, bytes }. */
	function encodeAll(target, w, h) {
		const out = new Float64Array(3 * w * h);
		const scratch = new Float64Array(3 * w * h);
		const full = Int32Array.from(storedOf(codec.encodeLab(target, w, h).idx));
		let cost = meanDist(target, renderStored(full, w, h, out), scratch);
		cost = sweepAll(target, w, h, full, D, out, scratch, cost);
		const res = [];
		let cur = full;
		for (let T = D; T >= minDigits; T--) {
			if (T < D) {
				cur = Int32Array.from(cur);
				cur[T] = 0;
				cost = meanDist(target, renderStored(cur, w, h, out), scratch);
				cost = sweepAll(target, w, h, cur, T, out, scratch, cost);
			}
			const payload = packDigits(cur);
			res.push({ T, stored: Array.from(cur), payload, cost, bytes: String(payload).length + attr.length + 3 });
		}
		// a second, upward pass: start each T from the (better converged) shorter solution when that is cheaper
		for (let k = res.length - 2; k >= 0; k--) {
			const shorter = res[k + 1];
			if (shorter.cost < res[k].cost - 1e-9) {
				const s = Int32Array.from(shorter.stored);
				const c = sweepAll(target, w, h, s, res[k].T, out, scratch, shorter.cost);
				if (c < res[k].cost) { const payload = packDigits(s); res[k] = { T: res[k].T, stored: Array.from(s), payload, cost: c, bytes: String(payload).length + attr.length + 3 }; }
			}
		}
		return res;
	}
	const hash = createHash("sha1").update(JSON.stringify({ variant, names, css: codec.css, VERSION })).digest("hex").slice(0, 12);
	const encDir = join(CACHE, `prog-${hash}`);
	/** Cached per image: the list of { T, payload, cost, bytes } for every truncation point. */
	async function encodeImage(imagePath) {
		const file = join(encDir, `${createHash("sha1").update(imagePath).digest("hex").slice(0, 16)}.json`);
		if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
		const img = await prepareImage(imagePath);
		const res = encodeAll(img.lab32, img.w32, img.h32).map(({ T, payload, cost, bytes }) => ({ T, payload, cost, bytes }));
		if (!existsSync(encDir)) mkdirSync(encDir, { recursive: true });
		writeFileSync(file, JSON.stringify(res));
		return res;
	}
	/** Rate-distortion choice: minimise 100*cost + lambda*bytes; optional cap on the number of decimal digits. */
	const choose = (res, lambda, maxBytes = Infinity, floorBits = 0) => {
		let best = null;
		for (const r of res) {
			if (r.bytes > maxBytes) continue;
			// floor: never truncate below the first prefix that holds floorBits bits (a guaranteed base tier)
			if (floorBits && r.T < D && bitsUpTo[r.T - 1] < floorBits) continue;
			const j = 100 * r.cost + lambda * r.bytes;
			if (!best || j < best.j - 1e-12) best = { ...r, j };
		}
		return best ?? res[res.length - 1];
	};
	const coverScale = (k, t) => { const e = 1 - t * k; const f = Math.abs(e) < 0.02 ? -0.02 : e; return (1 - f) / t; };
	return { variant, codec, css, coverScale, tile: [(2 * codec.cfg.R) / V.nodes[0], (2 * (codec.cfg.Ry ?? codec.cfg.R)) / V.nodes[1]], digits: ordered, D, total, bits: Math.log2(total), bitsUpTo, minDigits, Tmin, attr, render, renderStored, unpackDigits, packDigits, idxOf, storedOf, encodeAll, encodeImage, choose, sweepAll };
}

function defaultOrder(digits) {
	const first = ["L0,0c", "a0,0", "b0,0", "gain", "L0,1c", "L1,0c", "L0,2c", "L2,0", "L0,0f", "L0,1f", "L0,3", "b0,1", "L1,1", "L1,0f", "L0,2f"];
	const names = digits.map((d) => d.name);
	return [...first.filter((n) => names.includes(n)), ...names.filter((n) => !first.includes(n))];
}

/** Harness method for one lambda (same stylesheet for every lambda). */
export async function progMethod(variant, lambda, { maxBytes = Infinity, floorBits = 0, id, cover = false } = {}) {
	const P = await buildProg(variant, { cover });
	return {
		id: id ?? `lab-critic-prog-${variant}-l${String(Math.round(lambda * 100)).padStart(2, "0")}${floorBits ? `-f${floorBits}` : ""}${cover ? "-cover" : ""}`,
		description: `scalable tclow DCT codec (${P.codec.cfg.nodes.join("x")} cone blobs): one stylesheet, number length chosen per image by dE + ${lambda}*bytes${floorBits ? `, never below the ${floorBits}-bit base tier` : ""}; ${P.D} mixed-radix digits ordered by importance, centre-relative (${P.bits.toFixed(1)} bits at full length)`,
		bits: null,
		element: "img",
		css: P.css,
		async encode(imagePath) {
			const res = await P.encodeImage(imagePath);
			return { attrs: { [P.attr]: String(P.choose(res, lambda, maxBytes, floorBits).payload) } };
		},
	};
}

// ---- CLI -------------------------------------------------------------------------------------------
if (import.meta.main) {
	const [cmd, variant = "p16"] = process.argv.slice(2);
	if (cmd === "css" || cmd === "css-cover") {
		const P = await buildProg(variant, { cover: cmd === "css-cover" });
		console.log(P.css);
		console.error(`${P.css.length} B raw, ${brotliCompressSync(Buffer.from(P.css)).length} B brotli; digits: ${P.digits.map((d) => `${d.name}:${d.r}`).join(" ")}; ${P.bits.toFixed(2)} bits`);
	} else if (cmd === "design") {
		// Greedy importance order on the development corpus: repeatedly append the digit with the best mean-dE drop per bit.
		const images = await loadCorpus();
		const P0 = await buildProg(variant, { layout: null });
		const all = P0.digits.map((d) => d.name);
		const must = ["L0,0c", "a0,0", "b0,0"];
		let order = [...must];
		const evalOrder = async (names) => buildProg(variant, { layout: [...names, ...all.filter((n) => !names.includes(n))] });
		let P = await evalOrder(order);
		const W = images.map((img) => ({ target: img.lab32, w: img.w32, h: img.h32, out: new Float64Array(3 * img.w32 * img.h32), scratch: new Float64Array(3 * img.w32 * img.h32) }));
		// state per image: stored digits by NAME (so it survives re-ordering)
		const state = images.map(() => Object.fromEntries(all.map((n) => [n, 0])));
		const toStored = (Pk, st) => Int32Array.from(Pk.digits.map((d) => st[d.name]));
		const costs = new Float64Array(images.length);
		const resweep = (Pk, T) => {
			let sum = 0;
			images.forEach((_, i) => {
				const s = toStored(Pk, state[i]);
				const c0 = meanDist(W[i].target, Pk.renderStored(s, W[i].w, W[i].h, W[i].out), W[i].scratch);
				costs[i] = Pk.sweepAll(W[i].target, W[i].w, W[i].h, s, T, W[i].out, W[i].scratch, c0);
				Pk.digits.forEach((d, k) => { state[i][d.name] = s[k]; });
				sum += costs[i];
			});
			return sum / images.length;
		};
		let mean = resweep(P, order.length);
		console.log(`start ${order.join(" ")}: dE ${(mean * 100).toFixed(3)}`);
		while (order.length < all.length) {
			let best = null;
			for (const cand of all) {
				if (order.includes(cand)) continue;
				const dg = P0.digits.find((d) => d.name === cand);
				if (dg.after && !order.includes(dg.after)) continue;
				const Pk = await evalOrder([...order, cand]);
				const pos = order.length;
				let sum = 0;
				images.forEach((_, i) => {
					const s = toStored(Pk, state[i]);
					let c = costs[i];
					for (let v = 1; v < dg.r; v++) { s[pos] = v; const e = meanDist(W[i].target, Pk.renderStored(s, W[i].w, W[i].h, W[i].out), W[i].scratch); if (e < c) c = e; }
					sum += c;
				});
				const gain = (mean - sum / images.length) / Math.log2(dg.r);
				if (!best || gain > best.gain) best = { cand, gain };
			}
			order.push(best.cand);
			P = await evalOrder(order);
			mean = resweep(P, order.length);
			console.log(`+ ${best.cand.padEnd(7)} -> ${P.bitsUpTo[order.length - 1].toFixed(1).padStart(5)} bits  dE ${(mean * 100).toFixed(3)}`);
		}
		console.log(`paste into VARIANTS.${variant}.order:`, JSON.stringify(order));
	} else if (cmd === "eval") {
		const images = await loadCorpus();
		const P = await buildProg(variant);
		console.log(`digits (low place first): ${P.digits.map((d) => `${d.name}:${d.r}`).join(" ")} | ${P.bits.toFixed(2)} bits`);
		const t0 = performance.now();
		const all = [];
		for (const img of images) all.push(await P.encodeImage(img.path));
		console.log(`encode ${((performance.now() - t0) / images.length).toFixed(0)} ms/img (cached runs are instant)`);
		for (const lambda of [0, 0.03, 0.05, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4]) {
			let dE = 0, B = 0;
			const hist = {};
			for (const res of all) { const c = P.choose(res, lambda); dE += c.cost * 100; B += c.bytes; hist[c.bytes - 4] = (hist[c.bytes - 4] ?? 0) + 1; }
			console.log(`lambda ${String(lambda).padEnd(5)} model dE ${(dE / all.length).toFixed(3)} @ ${(B / all.length).toFixed(2)} B   digits histogram ${Object.entries(hist).map(([k, v]) => `${k}:${v}`).join(" ")}`);
		}
		for (const floor of [19, 23]) for (const lambda of [0.1, 0.15, 0.2, 0.3, 0.4]) {
			let dE = 0, B = 0;
			for (const res of all) { const c = P.choose(res, lambda, Infinity, floor); dE += c.cost * 100; B += c.bytes; }
			console.log(`floor ${floor} bits, lambda ${String(lambda).padEnd(5)} model dE ${(dE / all.length).toFixed(3)} @ ${(B / all.length).toFixed(2)} B`);
		}
		// fixed-length behaviour of the embedded stream: everyone truncated to at most n digits
		for (const n of [7, 8, 10, 12, 14, 16]) {
			let dE = 0, B = 0;
			for (const res of all) { const c = P.choose(res, 0, n + 4); dE += c.cost * 100; B += c.bytes; }
			console.log(`max ${String(n).padStart(2)} digits: model dE ${(dE / all.length).toFixed(3)} @ ${(B / all.length).toFixed(2)} B`);
		}
	}
}
