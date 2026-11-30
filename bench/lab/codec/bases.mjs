// Model constructors on top of the trained basis.json.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { LAB, combSet, dctSet, makeModel } from "./lib.mjs";

export const basis = JSON.parse(await readFile(join(LAB, "basis.json"), "utf8"));
const defaultBasis = basis;
const D = basis.list.length;
const baseSet = (transpose) => dctSet(basis.list, { transpose });
export async function loadBasis(file) {
	return JSON.parse(await readFile(join(LAB, file), "utf8"));
}

function meanFn(transpose, channels = [0, 1, 2], basis = defaultBasis) {
	return (w, h, portrait) => {
		const P = w * h;
		const base = baseSet(transpose)(w, h, portrait);
		const out = new Float64Array(3 * P);
		for (const c of channels) for (let d = 0; d < D; d++) {
			const m = basis.mean[c * D + d];
			if (!m) continue;
			for (let p = 0; p < P; p++) out[c * P + p] += m * base[d][p];
		}
		return out;
	};
}
/** All (channel, dct index) pairs sorted by training variance, descending. */
export function dctOrder(basis = defaultBasis) {
	const all = [];
	for (let c = 0; c < 3; c++) for (let d = 0; d < D; d++) all.push({ c, d, u: basis.list[d][0], v: basis.list[d][1], variance: basis.dctVar[c][d] });
	return all.sort((a, b) => b.variance - a.variance);
}
/** DCT model from a list of { c, d } (d indexes basis.list) or { c, u, v }. Mean image included unless mean:false. */
export function dctModel(name, sel, { transpose = false, mean = true, basis = defaultBasis } = {}) {
	const parts = sel.map((s) => {
		const d = s.d ?? basis.list.findIndex(([u, v]) => u === s.u && v === s.v);
		return { ch: s.c, set: dctSet([basis.list[d]], { transpose }) };
	});
	return makeModel(name, parts, mean ? meanFn(transpose, [0, 1, 2], basis) : null);
}
/** Separate-channel PCA: sel = list of { c, k } (k-th principal component of channel c). */
export function pcaOrder(pooledChroma = false, basis = defaultBasis) {
	const all = [];
	const names = pooledChroma ? ["pcaL", "pcaC", "pcaC"] : ["pcaL", "pcaA", "pcaB"];
	for (let c = 0; c < 3; c++) basis[names[c]].values.forEach((variance, k) => all.push({ c, k, variance: pooledChroma && c > 0 ? variance * (c === 1 ? 0.62 : 1.38) : variance }));
	return all.sort((a, b) => b.variance - a.variance);
}
export function pcaModel(name, sel, { transpose = false, pooledChroma = false, mean = true, basis = defaultBasis } = {}) {
	const names = pooledChroma ? ["pcaL", "pcaC", "pcaC"] : ["pcaL", "pcaA", "pcaB"];
	const parts = sel.map((s) => ({ ch: s.c, set: combSet(baseSet(transpose), [basis[names[s.c]].vectors[s.k]]) }));
	return makeModel(name, parts, mean ? meanFn(transpose, [0, 1, 2], basis) : null);
}
/** Joint PCA over (L,a,b) [which = "LAB"] : vector-valued components. */
export function pcaJointModel(name, K, { transpose = false, mean = true } = {}) {
	const vec = (w, h, portrait) => {
		const P = w * h;
		const base = baseSet(transpose)(w, h, portrait);
		return basis.pcaLAB.vectors.slice(0, K).map((row) => {
			const out = new Float64Array(3 * P);
			for (let c = 0; c < 3; c++) for (let d = 0; d < D; d++) {
				const m = row[c * D + d];
				if (Math.abs(m) < 1e-5) continue;
				for (let p = 0; p < P; p++) out[c * P + p] += m * base[d][p];
			}
			return out;
		});
	};
	return makeModel(name, [{ vec }], mean ? meanFn(transpose) : null);
}
/** L from PCA-L, chroma from the joint a+b PCA (vector-valued over a and b). */
export function pcaLabAbModel(name, kL, kAB, { transpose = false } = {}) {
	const vec = (w, h, portrait) => {
		const P = w * h;
		const base = baseSet(transpose)(w, h, portrait);
		return basis.pcaAB.vectors.slice(0, kAB).map((row) => {
			const out = new Float64Array(3 * P);
			for (let c = 1; c < 3; c++) for (let d = 0; d < D; d++) {
				const m = row[(c - 1) * D + d];
				if (Math.abs(m) < 1e-5) continue;
				for (let p = 0; p < P; p++) out[c * P + p] += m * base[d][p];
			}
			return out;
		});
	};
	const parts = [];
	for (let k = 0; k < kL; k++) parts.push({ ch: 0, set: combSet(baseSet(transpose), [basis.pcaL.vectors[k]]) });
	parts.push({ vec });
	return makeModel(name, parts, meanFn(transpose));
}
