// Trains fixed linear bases on the held-out picsum set (never the corpus):
// DCT variances, PCA for L, pooled-chroma PCA, joint a+b PCA, joint Lab PCA.
// Every basis is stored as a matrix over the 12×8 DCT-II cosines, so it is resolution independent.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LAB, dctRect, dctSet, eigSym, loadTrain } from "./lib.mjs";

export const NU = 12;
export const NV = 8;
export const DCT_LIST = dctRect(NU, NV);
const D = DCT_LIST.length;

/** Projects planar Oklab onto the DCT list (orthonormal on the pixel grid): returns Float64Array(3D). */
export function dctCoefs(lab, w, h, portrait, transpose = false) {
	const base = dctSet(DCT_LIST, { transpose })(w, h, portrait);
	const P = w * h;
	const out = new Float64Array(3 * D);
	for (let c = 0; c < 3; c++) for (let d = 0; d < D; d++) {
		let s = 0;
		const b = base[d];
		for (let p = 0; p < P; p++) s += b[p] * lab[c * P + p];
		out[c * D + d] = s / P;
	}
	return out;
}
function pca(rows, dim) {
	const mean = new Float64Array(dim);
	for (const r of rows) for (let i = 0; i < dim; i++) mean[i] += r[i] / rows.length;
	const C = new Float64Array(dim * dim);
	for (const r of rows) for (let i = 0; i < dim; i++) {
		const a = r[i] - mean[i];
		for (let j = i; j < dim; j++) C[i * dim + j] += (a * (r[j] - mean[j])) / rows.length;
	}
	for (let i = 0; i < dim; i++) for (let j = 0; j < i; j++) C[i * dim + j] = C[j * dim + i];
	const { values, vectors } = eigSym(C, dim);
	// sign convention: largest-magnitude entry positive
	for (const v of vectors) {
		let m = 0;
		for (let i = 0; i < dim; i++) if (Math.abs(v[i]) > Math.abs(v[m])) m = i;
		if (v[m] < 0) for (let i = 0; i < dim; i++) v[i] = -v[i];
	}
	return { mean, values, vectors };
}

if (import.meta.main) {
	const dirName = process.argv[2] ?? "train";
	const outName = process.argv[3] ?? "basis.json";
	const train = await loadTrain(dirName, { flip: true });
	console.log(train.length, "training samples (with flips)");
	const coefs = train.map((img) => dctCoefs(img.lab64, img.w64, img.h64, img.portrait));
	const sub = (c) => coefs.map((v) => v.subarray(c * D, (c + 1) * D));
	const round = (v) => Array.from(v, (x) => Math.round(x * 1e6) / 1e6);
	const keep = 72;
	const out = { NU, NV, list: DCT_LIST };
	const pL = pca(sub(0), D);
	const pA = pca(sub(1), D);
	const pB = pca(sub(2), D);
	const pC = pca([...sub(1), ...sub(2)], D); // pooled chroma basis (mean handled per channel below)
	const pAB = pca(coefs.map((v) => v.subarray(D, 3 * D)), 2 * D);
	const pLab = pca(coefs, 3 * D);
	out.mean = round(pLab.mean);
	// DCT variance per (channel, coefficient)
	out.dctVar = [0, 1, 2].map((c) => round(DCT_LIST.map((_, d) => {
		let s = 0;
		for (const v of coefs) s += (v[c * D + d] - pLab.mean[c * D + d]) ** 2;
		return s / coefs.length;
	})));
	for (const [name, p] of Object.entries({ L: pL, A: pA, B: pB, C: pC, AB: pAB, LAB: pLab })) {
		out[`pca${name}`] = { values: round(p.values.slice(0, keep)), vectors: p.vectors.slice(0, keep).map(round) };
	}
	await writeFile(join(LAB, outName), JSON.stringify(out));
	console.log("L eig:", pL.values.slice(0, 12).map((v) => (v * 1e4).toFixed(1)).join(" "));
	console.log("A eig:", pA.values.slice(0, 8).map((v) => (v * 1e4).toFixed(2)).join(" "));
	console.log("B eig:", pB.values.slice(0, 8).map((v) => (v * 1e4).toFixed(2)).join(" "));
	console.log("LAB eig:", pLab.values.slice(0, 16).map((v) => (v * 1e4).toFixed(1)).join(" "));
	console.log("mean DC L,a,b:", pLab.mean[0].toFixed(3), pLab.mean[D].toFixed(4), pLab.mean[2 * D].toFixed(4));
	const tot = (p) => p.values.reduce((a, b) => a + b, 0);
	console.log("total var L", (tot(pL) * 1e4).toFixed(1), "A", (tot(pA) * 1e4).toFixed(1), "B", (tot(pB) * 1e4).toFixed(1));
}
