// E03: UNQUANTISED K-term approximation: how should K real degrees of freedom be spent?
// grid (equal res) vs grid L+low-res chroma vs variance-ordered DCT vs PCA (separate / joint).
import { dctModel, dctOrder, pcaJointModel, pcaModel, pcaOrder } from "./bases.mjs";
import { evalContinuous, fmt, gridSet, labModel, loadCorpus } from "./lib.mjs";

const images = await loadCorpus();
const show = (label, K, model, fit = "ls") => console.log(`${label.padEnd(28)} K=${String(K).padStart(3)} ${fit} | ${fmt(evalContinuous(model, images, { fit }))}`);

const g = (nx, ny) => gridSet(nx, ny, "cub");
const grids = [
	["grid 1x1+1x1", g(1, 1), g(1, 1)],
	["grid 2x1 L + 1x1 ab", g(2, 1), g(1, 1)],
	["grid 2x2 L + 1x1 ab", g(2, 2), g(1, 1)],
	["grid 3x2 L + 1x1 ab", g(3, 2), g(1, 1)],
	["grid 2x2 Lab", g(2, 2), g(2, 2)],
	["grid 4x3 L + 1x1 ab", g(4, 3), g(1, 1)],
	["grid 3x2 Lab", g(3, 2), g(3, 2)],
	["grid 4x3 L + 2x2 ab", g(4, 3), g(2, 2)],
	["grid 5x4 L + 2x1 ab", g(5, 4), g(2, 1)],
	["grid 5x4 L + 2x2 ab", g(5, 4), g(2, 2)],
	["grid 6x4 L + 2x2 ab", g(6, 4), g(2, 2)],
	["grid 6x4 L + 3x2 ab", g(6, 4), g(3, 2)],
	["grid 4x3 Lab", g(4, 3), g(4, 3)],
	["grid 8x6 L + 3x2 ab", g(8, 6), g(3, 2)],
	["grid 8x6 L + 4x3 ab", g(8, 6), g(4, 3)],
	["grid 6x4 Lab", g(6, 4), g(6, 4)],
	["grid 12x8 L + 4x3 ab", g(12, 8), g(4, 3)],
];
for (const [label, sl, sc] of grids) {
	const m = labModel(label, sl, sc);
	const K = m.build(32, 21, false).K;
	show(label, K, m);
	if (K <= 40) show(label, K, m, "l1");
}
const dOrd = dctOrder();
const pOrd = pcaOrder();
for (const K of [3, 5, 6, 8, 9, 12, 14, 16, 18, 20, 24, 30, 36, 48, 60, 72, 96, 120]) {
	const dsel = dOrd.slice(0, K);
	const nl = dsel.filter((s) => s.c === 0).length;
	show(`dct var-order (L${nl}+ab${K - nl})`, K, dctModel("d", dsel));
	const psel = pOrd.slice(0, K);
	const pl = psel.filter((s) => s.c === 0).length;
	show(`pca sep (L${pl}+ab${K - pl})`, K, pcaModel("p", psel));
	if (K <= 48) show("pca joint Lab", K, pcaJointModel("j", K));
	if (K <= 36) {
		show(`dct var-order (L${nl}+ab${K - nl})`, K, dctModel("d", dsel), "l1");
		show(`pca sep (L${pl}+ab${K - pl})`, K, pcaModel("p", psel), "l1");
	}
}
