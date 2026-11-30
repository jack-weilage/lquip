// Rate-distortion machinery for transform codecs (DCT / PCA) with trained Lloyd-Max quantisers.
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { basis as defaultBasis, dctModel, dctOrder, pcaModel, pcaOrder } from "./bases.mjs";
const basis = defaultBasis;
import { LAB, allocate, encodeQuant, evalQuant, lloyd, loadTrain, trainQuantisers, uniformLevels } from "./lib.mjs";
import { dctCoefs } from "./train.mjs";

const D = basis.list.length;

/** Mean-removed DCT coefficients (3·96 per image) of the training set, cached on disk. */
export async function trainDct(dirName = "train", flip = true, basis = defaultBasis) {
	const file = join(LAB, `cache-${dirName}-dct${flip ? "-flip" : ""}.f64`);
	let flat;
	if (existsSync(file)) flat = new Float64Array((await readFile(file)).buffer.slice(0));
	else {
		const train = await loadTrain(dirName, { flip });
		flat = new Float64Array(train.length * 3 * D);
		train.forEach((img, i) => flat.set(dctCoefs(img.lab64, img.w64, img.h64, img.portrait), i * 3 * D));
		await writeFile(file, Buffer.from(flat.buffer));
	}
	const rows = [];
	for (let i = 0; i < flat.length / (3 * D); i++) {
		const r = flat.slice(i * 3 * D, (i + 1) * 3 * D);
		for (let j = 0; j < 3 * D; j++) r[j] -= basis.mean[j];
		rows.push(r);
	}
	return rows;
}
/** Training coefficients for a DCT selection [{c,d}] or PCA selection [{c,k}]. */
export function projectTrain(rows, kind, sel, basis = defaultBasis) {
	const names = ["pcaL", "pcaA", "pcaB"];
	return rows.map((r) => Float64Array.from(sel, (s) => {
		if (kind === "dct") return r[s.c * D + s.d];
		const v = basis[names[s.c]].vectors[s.k];
		let dot = 0;
		for (let d = 0; d < D; d++) dot += v[d] * r[s.c * D + d];
		return dot;
	}));
}
export function pool(kind, size = 80, basis = defaultBasis) {
	return (kind === "dct" ? dctOrder(basis) : pcaOrder(false, basis)).slice(0, size);
}
export function modelFor(kind, sel, opts) {
	return kind === "dct" ? dctModel("dct", sel, opts) : pcaModel("pca", sel, opts);
}
/**
 * Builds a codec for `budget` bits: greedy allocation over the pool, Lloyd-Max levels.
 * chromaWeight scales the distortion of a/b coefficients in the allocation.
 * quant: "lloyd" | "uniform" (uniform over ±range·sigma).
 */
export function buildCodec(kind, rows, budget, { poolSize = 100, chromaWeight = 1, quant = "lloyd", maxBits = 6, range = 2.2, modelOpts, basis = defaultBasis } = {}) {
	const cand = pool(kind, poolSize, basis);
	const coefs = projectTrain(rows, kind, cand, basis);
	modelOpts = { ...modelOpts, basis };
	let { tables, dist } = trainQuantisers(coefs, cand.length, maxBits);
	if (quant === "uniform") {
		tables = cand.map((_, k) => {
			const samples = coefs.map((c) => c[k]);
			const sd = Math.sqrt(samples.reduce((a, v) => a + v * v, 0) / samples.length);
			return Array.from({ length: maxBits + 1 }, (_, b) => {
				if (b === 0) return Float64Array.of(0);
				// range chosen per bit count: wider for more levels
				const r = range * sd * (0.6 + 0.2 * b);
				return uniformLevels(-r, r, 1 << b);
			});
		});
		dist = tables.map((t, k) => t.map((lv) => {
			let s = 0;
			for (const c of coefs) {
				let bd = Infinity;
				for (const l of lv) bd = Math.min(bd, (c[k] - l) ** 2);
				s += bd;
			}
			return s / coefs.length;
		}));
	}
	const weights = cand.map((s) => (s.c === 0 ? 1 : chromaWeight));
	const bits = allocate(dist, weights, budget, maxBits);
	const sel = [];
	const levels = [];
	const selBits = [];
	cand.forEach((s, k) => {
		if (bits[k] > 0) {
			sel.push(s);
			levels.push(tables[k][bits[k]]);
			selBits.push(bits[k]);
		}
	});
	return { kind, sel, levels, bits: selBits, model: modelFor(kind, sel, modelOpts), budget };
}
export function describe(codec) {
	const part = (c) => codec.sel.map((s, i) => (s.c === c ? codec.bits[i] : null)).filter((b) => b != null);
	return `L[${part(0).join("")}] a[${part(1).join("")}] b[${part(2).join("")}]`;
}
export function evalCodec(codec, images, opts) {
	return evalQuant(codec.model, images, codec.levels, opts);
}

/**
 * Gain-adaptive codec: `gainBits` select one of 2^g multipliers applied to the levels of every
 * non-DC coefficient (per image). Tables are trained on contrast-normalised coefficients.
 */
export function buildGainCodec(kind, rows, budget, { gainBits = 2, poolSize = 100, chromaWeight = 2, maxBits = 6, modelOpts, basis = defaultBasis } = {}) {
	const cand = pool(kind, poolSize, basis);
	const coefs = projectTrain(rows, kind, cand, basis);
	const K = cand.length;
	const isDcSel = (s) => (kind === "dct" ? s.d === 0 : s.k === 0);
	const sigma = cand.map((_, k) => Math.sqrt(coefs.reduce((a, c) => a + c[k] * c[k], 0) / coefs.length));
	const ref = cand.map((s, k) => (!isDcSel(s) && s.c === 0 ? k : -1)).filter((k) => k >= 0).slice(0, 12);
	const s = coefs.map((c) => Math.max(0.15, Math.sqrt(ref.reduce((a, k) => a + (c[k] / sigma[k]) ** 2, 0) / ref.length)));
	const norm = coefs.map((c, i) => c.map((v, k) => (isDcSel(cand[k]) ? v : v / s[i])));
	const { tables, dist } = trainQuantisers(norm, K, maxBits);
	const ms2 = s.reduce((a, v) => a + v * v, 0) / s.length;
	const gdist = dist.map((d, k) => (isDcSel(cand[k]) ? d : d.map((v) => v * ms2)));
	const weights = cand.map((c) => (c.c === 0 ? 1 : chromaWeight));
	const bits = allocate(gdist, weights, budget - gainBits, maxBits);
	const gains = lloyd(s.map(Math.log), 1 << gainBits).map(Math.exp);
	const sel = [], levels = [], selBits = [];
	cand.forEach((c, k) => {
		if (bits[k] > 0) {
			sel.push(c);
			levels.push(tables[k][bits[k]]);
			selBits.push(bits[k]);
		}
	});
	return { kind, sel, levels, bits: selBits, gains, gainBits, isDc: sel.map(isDcSel), model: modelFor(kind, sel, { ...modelOpts, basis }), budget };
}
/** Encodes with any codec from this module (gain-adaptive or not). Returns { coefs, idx, gainIdx, cost }. */
export function encodeCodec(codec, built, target, opts = { mode: "cd1" }) {
	if (!codec.gains) return encodeQuant(built, target, codec.levels, opts);
	let best;
	codec.gains.forEach((gain, gainIdx) => {
		const levels = codec.levels.map((lv, i) => (codec.isDc[i] ? lv : lv.map((v) => v * gain)));
		const e = encodeQuant(built, target, levels, opts);
		if (!best || e.cost < best.cost) best = { ...e, gainIdx };
	});
	return best;
}
