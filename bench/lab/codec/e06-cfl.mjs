// E06: chroma-from-luma (CfL). a(x) = a_dc + alphaA * L_ac(x), b(x) = b_dc + alphaB * L_ac(x):
// two extra numbers per image make every luma AC coefficient also carry chroma.
// Unquantised comparison at equal degrees of freedom.
import { pcaModel, pcaOrder } from "./bases.mjs";
import { aggregate, fastScore, fitLS, fmt, labPlanarToRgb, loadCorpus, reconstruct } from "./lib.mjs";

const images = await loadCorpus();

/** Returns a per-image `built` whose luma AC components also drive a and b. acFrom: first AC index. */
export function cflBuilt(built, alphaA, alphaB, isLumaAc) {
	const P = built.P;
	const Phi = built.Phi.map((phi, k) => {
		if (!isLumaAc(k)) return phi;
		const v = Float64Array.from(phi);
		for (let p = 0; p < P; p++) {
			v[P + p] = alphaA * phi[p];
			v[2 * P + p] = alphaB * phi[p];
		}
		return v;
	});
	return { K: built.K, Phi, mean: built.mean, P, planes: built.planes.map((pl, k) => (isLumaAc(k) ? [0, 1, 2] : pl)) };
}
/** Alternating least squares for (coefs, alphaA, alphaB). */
export function fitCfl(built, target, isLumaAc, iters = 4) {
	const P = built.P;
	let coefs = fitLS(built, target);
	let aA = 0;
	let aB = 0;
	for (let it = 0; it < iters; it++) {
		// luma AC field from current coefs
		const f = new Float64Array(P);
		for (let k = 0; k < built.K; k++) if (isLumaAc(k)) for (let p = 0; p < P; p++) f[p] += coefs[k] * built.Phi[k][p];
		// residual chroma without the CfL term
		const flat = reconstruct(built, coefs.map((c, k) => (built.planes[k][0] === 0 ? 0 : c)));
		let ff = 0, fa = 0, fb = 0;
		for (let p = 0; p < P; p++) {
			ff += f[p] * f[p];
			fa += f[p] * (target[P + p] - flat[P + p]);
			fb += f[p] * (target[2 * P + p] - flat[2 * P + p]);
		}
		aA = fa / (ff + 1e-12);
		aB = fb / (ff + 1e-12);
		coefs = fitLS(cflBuilt(built, aA, aB, isLumaAc), target);
	}
	return { coefs, aA, aB };
}

if (import.meta.main) {
	const ord = pcaOrder();
	const L = ord.filter((s) => s.c === 0);
	const A = ord.filter((s) => s.c === 1);
	const B = ord.filter((s) => s.c === 2);
	const alphas = [];
	for (const kL of [4, 6, 9, 13, 20, 30]) {
		const evalModel = (sel, cfl) => aggregate(images.map((img) => {
			const model = pcaModel("m", sel);
			const b32 = model.build(img.w32, img.h32, img.portrait);
			const b64 = model.build(img.w64, img.h64, img.portrait);
			const isAc = (k) => sel[k].c === 0 && sel[k].k > 0;
			if (!cfl) {
				const coefs = fitLS(b32, img.lab32);
				return fastScore(img, labPlanarToRgb(reconstruct(b32, coefs)), labPlanarToRgb(reconstruct(b64, coefs)));
			}
			const { coefs, aA, aB } = fitCfl(b32, img.lab32, isAc);
			if (kL === 13) alphas.push([aA, aB]);
			return fastScore(img, labPlanarToRgb(reconstruct(cflBuilt(b32, aA, aB, isAc), coefs)), labPlanarToRgb(reconstruct(cflBuilt(b64, aA, aB, isAc), coefs)));
		}));
		const base = [...L.slice(0, kL), A[0], B[0]];
		console.log(`L${kL}+abDC            K=${kL + 2} | ${fmt(evalModel(base, false))}`);
		console.log(`L${kL}+abDC+CfL        K=${kL + 4} | ${fmt(evalModel(base, true))}`);
		console.log(`L${kL + 2}+abDC          K=${kL + 4} | ${fmt(evalModel([...L.slice(0, kL + 2), A[0], B[0]], false))}`);
		console.log(`L${kL}+abDC+a1+b1      K=${kL + 4} | ${fmt(evalModel([...base, A[1], B[1]], false))}`);
		console.log(`L${kL}+abDC+b1+b2      K=${kL + 4} | ${fmt(evalModel([...base, B[1], B[2]], false))}`);
		console.log(`L${kL}+abDC+a1+b1+CfL  K=${kL + 6} | ${fmt(evalModel([...base, A[1], B[1]], true))}`);
	}
	const sd = (i) => Math.sqrt(alphas.reduce((a, v) => a + v[i] * v[i], 0) / alphas.length);
	console.log("alpha sd (a,b):", sd(0).toFixed(3), sd(1).toFixed(3), "range a", Math.min(...alphas.map((v) => v[0])).toFixed(2), Math.max(...alphas.map((v) => v[0])).toFixed(2), "range b", Math.min(...alphas.map((v) => v[1])).toFixed(2), Math.max(...alphas.map((v) => v[1])).toFixed(2));
}
