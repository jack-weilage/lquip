// tchigh lab library: what the multi-number generator needs on top of the tclow library
// (bench/lab/tclow/lib.mjs, imported read-only): the separable hard-cell + Gaussian-blur kernel,
// sparse blob weights, and quantiser training with a mixed-radix allocation that is packed into
// several payload words.
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lloydP } from "../codec/e18-chroma-safe.mjs";
import { lloyd, quantMse } from "../codec/lib.mjs";

export * from "../tclow/lib.mjs";
export const LAB = dirname(fileURLToPath(import.meta.url));
export const CACHE = join(LAB, "cache");
if (!existsSync(CACHE)) mkdirSync(CACHE, { recursive: true });

// ---------------------------------------------------------------------------------------------
// Hard cells blurred by a Gaussian whose result is renormalised by the blurred coverage (what the alpha-keyed SVG
// filter does at the box edges). Separable: weight of node (i,j) at (x,y) = kx[i][x] * ky[j][y].

const erf = (x) => { const s = Math.sign(x); const a = Math.abs(x); const t = 1 / (1 + 0.3275911 * a); return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); };
const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
/** k[i][x]: weight of cell i (of n) at pixel centre x (of m); sigma in cells. */
export function cellKernels(n, m, sigma) {
	const k = Array.from({ length: n }, () => new Float64Array(m));
	const s = sigma / n;
	for (let x = 0; x < m; x++) {
		const t = (x + 0.5) / m;
		let sum = 0;
		for (let i = 0; i < n; i++) { const v = Phi(((i + 1) / n - t) / s) - Phi((i / n - t) / s); k[i][x] = v; sum += v; }
		for (let i = 0; i < n; i++) k[i][x] /= sum;
	}
	return k;
}

/** Sparse form of dense weight images: for each control j the pixels it touches. */
export function sparsify(weights, eps = 1e-7) {
	return weights.map((w) => {
		const ps = [];
		for (let p = 0; p < w.length; p++) if (Math.abs(w[p]) > eps) ps.push(p);
		return { p: Int32Array.from(ps), w: Float64Array.from(ps, (p) => w[p]) };
	});
}

// ---------------------------------------------------------------------------------------------
// Quantiser training (same statistics as tclow's trainCodec) with the allocation split off, so that level
// counts can be packed into several words.

/**
 * pool: [{ ch, dc, coef(row), weight }]. Returns { table(k, n) -> { lv, d }, gains }.
 * forced: Set of pool indices whose tables are tail-aware (L4-Lloyd on the un-normalised coefficient).
 */
export function trainTables(rows, pool, { gainLevels = 4, forced = new Set() } = {}) {
	const coefs = rows.map((r) => Float64Array.from(pool, (c) => c.coef(r)));
	const sigma = pool.map((_, k) => Math.sqrt(coefs.reduce((a, c) => a + c[k] * c[k], 0) / coefs.length));
	const ref = pool.map((c, k) => (!c.dc && c.ch === 0 ? k : -1)).filter((k) => k >= 0).slice(0, 12);
	const sc = coefs.map((c) => (gainLevels > 1 ? Math.max(0.15, Math.sqrt(ref.reduce((a, k) => a + (c[k] / sigma[k]) ** 2, 0) / ref.length)) : 1));
	const ms2 = sc.reduce((a, v) => a + v * v, 0) / sc.length;
	const samples = pool.map((c, k) => coefs.map((r, i) => (c.dc ? r[k] : r[k] / sc[i])));
	const cache = pool.map(() => new Map());
	const table = (k, n) => {
		if (!cache[k].has(n)) {
			const lv = n === 1 ? Float64Array.of(0) : forced.has(k) && n <= 16 ? lloydP(coefs.map((c) => c[k]), n, 4) : lloyd(samples[k], n);
			cache[k].set(n, { lv, d: quantMse(samples[k], lv) * (pool[k].dc ? 1 : ms2) * pool[k].weight });
		}
		return cache[k].get(n);
	};
	const gains = gainLevels > 1 ? Array.from(lloyd(sc.map(Math.log), gainLevels), Math.exp) : [1];
	return { table, gains, sigma };
}

/** Best-fit-decreasing packing of radices into words: product of the radices of word w <= caps[w]. */
export function packWords(items, caps) {
	const prod = caps.map(() => 1);
	const words = caps.map(() => []);
	for (const it of [...items].sort((a, b) => b.m - a.m)) {
		let best = -1;
		let bestRoom = Infinity;
		for (let w = 0; w < caps.length; w++) {
			const room = caps[w] / prod[w];
			if (prod[w] * it.m <= caps[w] && room < bestRoom) { best = w; bestRoom = room; }
		}
		if (best < 0) return null;
		prod[best] *= it.m;
		words[best].push(it);
	}
	return { words, prod };
}

/**
 * Greedy mixed-radix allocation (best distortion drop per bit) under the total capacity, then packing into words;
 * greedy steps are undone from the end until the radices pack, and the room left in each word is refilled.
 * Returns { levels (per pool entry, 1 = not coded), words: [[{ k | gain, m }]], prod }.
 */
export function allocate(T, pool, { caps, gainLevels = 4, start = new Map(), maxLevels = 64, fixed = null }) {
	const K = pool.length;
	const levels = new Int32Array(K).fill(1);
	for (const [k, n] of start) levels[k] = n;
	const total = caps.reduce((a, c) => a * BigInt(Math.floor(c)), 1n);
	let product = BigInt(gainLevels);
	for (const [, n] of start) product *= BigInt(n);
	const history = [];
	const gainOf = (k, n, next) => (T.table(k, n).d - T.table(k, next).d) / (Math.log2(next) - Math.log2(n));
	if (fixed) fixed.forEach((n, k) => { levels[k] = n; });
	else for (;;) {
		let best = -1;
		let bestGain = 0;
		for (let k = 0; k < K; k++) {
			const n = levels[k];
			if (n + 1 > maxLevels) continue;
			if ((product / BigInt(n)) * BigInt(n + 1) > total) continue;
			const g = gainOf(k, n, n + 1);
			if (g > bestGain) { bestGain = g; best = k; }
		}
		if (best < 0) break;
		product = (product / BigInt(levels[best])) * BigInt(levels[best] + 1);
		levels[best]++;
		history.push(best);
	}
	const items = () => {
		const list = gainLevels > 1 ? [{ gain: true, m: gainLevels }] : [];
		for (let k = 0; k < K; k++) if (levels[k] > 1) list.push({ k, m: levels[k] });
		return list;
	};
	let packed = packWords(items(), caps);
	while (!packed) {
		if (!history.length) throw new Error("allocation does not fit the words");
		levels[history.pop()]--;
		packed = packWords(items(), caps);
	}
	if (!fixed) for (;;) {
		// refill: raise a coded field inside its word, or start a new field in the roomiest word
		const { words, prod } = packed;
		let best = null;
		const roomiest = prod.reduce((b, p, w) => (caps[w] / p > caps[b] / prod[b] ? w : b), 0);
		for (let k = 0; k < K; k++) {
			const n = levels[k];
			if (n + 1 > maxLevels) continue;
			const w = n > 1 ? words.findIndex((list) => list.some((it) => it.k === k)) : roomiest;
			if ((prod[w] / n) * (n + 1) > caps[w]) continue;
			const g = gainOf(k, n, n + 1);
			if (!best || g > best.g) best = { k, w, g };
		}
		if (!best || best.g <= 0) break;
		const n = levels[best.k];
		levels[best.k] = n + 1;
		const it = words[best.w].find((x) => x.k === best.k);
		if (it) it.m = n + 1;
		else words[best.w].push({ k: best.k, m: n + 1 });
		prod[best.w] = (prod[best.w] / n) * (n + 1);
	}
	return { levels, words: packed.words, prod: packed.prod };
}
