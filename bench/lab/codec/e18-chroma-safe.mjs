// E18: the dE-optimal allocation starves chroma (strawberries turn brown at 20 bits). How much dE
// does a "chroma-safe" layout cost: guaranteed bits for the a and b DC with wide (L4-optimal, tail-aware)
// level tables? Reports mean dE plus chroma-specific errors (dC = mean hypot(da, db) x100).
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LAB, allocate, fastScore, labPlanarToRgb, loadCorpus, lloyd, meanOf, nearest, reconstruct, trainQuantisers } from "./lib.mjs";
import { encodeCodec, modelFor, pool, projectTrain, trainDct } from "./rd.mjs";

/** Lloyd for the L^p error (p = 4 puts levels further out than MSE-optimal ones). */
export function lloydP(samples, n, p = 4, iters = 30) {
	let levels = lloyd(samples, n);
	if (n === 1 || p === 2) return levels;
	const s = Float64Array.from(samples).sort();
	for (let it = 0; it < iters; it++) {
		const groups = Array.from({ length: n }, () => []);
		for (const v of s) groups[nearest(levels, v)].push(v);
		levels = levels.map((lv, i) => {
			const g = groups[i];
			if (!g.length) return lv;
			let lo = g[0], hi = g[g.length - 1];
			for (let k = 0; k < 40; k++) { // minimise sum |x-c|^p by bisection on the derivative
				const c = (lo + hi) / 2;
				let d = 0;
				for (const v of g) d += Math.sign(c - v) * Math.abs(c - v) ** (p - 1);
				if (d > 0) hi = c; else lo = c;
			}
			return (lo + hi) / 2;
		}).sort();
	}
	return levels;
}
/** kind "pca"/"dct"; chromaDc: [bitsA, bitsB] forced; p: norm for those tables; gainBits. */
export function buildSafeCodec(kind, rows, budget, { chromaDc = [3, 3], p = 4, gainBits = 2, chromaWeight = 2, filter = () => true } = {}) {
	const cand = pool(kind, 288).filter(filter).slice(0, 100);
	const coefs = projectTrain(rows, kind, cand);
	const isDcSel = (s) => (kind === "dct" ? s.d === 0 : s.k === 0);
	const sigma = cand.map((_, k) => Math.sqrt(coefs.reduce((a, c) => a + c[k] * c[k], 0) / coefs.length));
	const ref = cand.map((s, k) => (!isDcSel(s) && s.c === 0 ? k : -1)).filter((k) => k >= 0).slice(0, 12);
	const sc = coefs.map((c) => (gainBits ? Math.max(0.15, Math.sqrt(ref.reduce((a, k) => a + (c[k] / sigma[k]) ** 2, 0) / ref.length)) : 1));
	const norm = coefs.map((c, i) => c.map((v, k) => (isDcSel(cand[k]) ? v : v / sc[i])));
	const { tables, dist } = trainQuantisers(norm, cand.length, 6);
	const ms2 = sc.reduce((a, v) => a + v * v, 0) / sc.length;
	const forced = (s) => s.c > 0 && isDcSel(s);
	// forced comps are removed from the greedy allocation (weight 0 and flat distortion)
	const gdist = dist.map((d, k) => (forced(cand[k]) ? d.map(() => 0) : isDcSel(cand[k]) ? d : d.map((v) => v * ms2)));
	const weights = cand.map((c) => (c.c === 0 ? 1 : chromaWeight));
	const bits = allocate(gdist, weights, budget - gainBits - chromaDc[0] - chromaDc[1], 6);
	const sel = [], levels = [], selBits = [];
	cand.forEach((c, k) => {
		const b = forced(c) ? chromaDc[c.c - 1] : bits[k];
		if (b > 0 && !(forced(c) && bits[k] > 0 && false)) {
			sel.push(c);
			levels.push(forced(c) ? lloydP(coefs.map((v) => v[k]), 1 << b, p) : tables[k][b]);
			selBits.push(b);
		}
	});
	return { kind, sel, levels, bits: selBits, gains: gainBits ? lloyd(sc.map(Math.log), 1 << gainBits).map(Math.exp) : null, gainBits, isDc: sel.map(isDcSel), model: modelFor(kind, sel), budget };
}
export function chromaStats(images, codec) {
	const rows = images.map((img) => {
		const built = codec.model.build(img.w32, img.h32, img.portrait);
		const { coefs } = encodeCodec(codec, built, img.lab32);
		const rec = reconstruct(built, coefs);
		const P = built.P;
		let dC = 0, mA = 0, mB = 0;
		for (let p = 0; p < P; p++) {
			dC += Math.hypot(rec[P + p] - img.lab32[P + p], rec[2 * P + p] - img.lab32[2 * P + p]);
			mA += (rec[P + p] - img.lab32[P + p]) / P;
			mB += (rec[2 * P + p] - img.lab32[2 * P + p]) / P;
		}
		const b64 = codec.model.build(img.w64, img.h64, img.portrait);
		return { ...fastScore(img, labPlanarToRgb(rec), labPlanarToRgb(reconstruct(b64, coefs))), dC: (dC / P) * 100, cast: Math.hypot(mA, mB) * 100, name: img.name };
	});
	const worst = rows.reduce((a, r) => (r.cast > a.cast ? r : a));
	return { dE: meanOf(rows, "dE"), ssim: meanOf(rows, "ssim"), psnr: meanOf(rows, "psnr"), dEBlur: meanOf(rows, "dEBlur"), dC: meanOf(rows, "dC"), cast: meanOf(rows, "cast"), worstCast: worst.cast, worstName: worst.name, worstDE: Math.max(...rows.map((r) => r.dE)) };
}

if (import.meta.main) {
	const images = await loadCorpus();
	const rows = await trainDct();
	const show = (label, codec) => {
		const s = chromaStats(images, codec);
		const part = (c) => codec.sel.map((x, i) => (x.c === c ? codec.bits[i] : null)).filter((b) => b != null).join("");
		console.log(`${label.padEnd(34)} | dE ${s.dE.toFixed(2)} ssim ${s.ssim.toFixed(3)} psnr ${s.psnr.toFixed(2)} dEBlur ${s.dEBlur.toFixed(2)} | chroma err mean ${s.dC.toFixed(2)}, colour cast mean ${s.cast.toFixed(2)} worst ${s.worstCast.toFixed(1)} (${s.worstName}), worst-image dE ${s.worstDE.toFixed(1)} | L[${part(0)}] a[${part(1)}] b[${part(2)}]`);
		return s;
	};
	const safe = {};
	for (const B of [20, 32, 48, 64, 96, 128]) {
		show(`${B}b dE-optimal (cw 2, MSE Lloyd)`, buildSafeCodec("pca", rows, B, { chromaDc: [0, 0] }).sel.length ? (await import("./rd.mjs")).buildGainCodec("pca", rows, B, { gainBits: 2, chromaWeight: 2 }) : null);
		for (const [ba, bb, p] of [[2, 3, 4], [3, 3, 2], [3, 3, 4], [3, 4, 4], [4, 4, 4], [4, 4, 8]]) {
			if (B === 20 && ba + bb > 7) continue;
			const codec = buildSafeCodec("pca", rows, B, { chromaDc: [ba, bb], p });
			show(`${B}b safe a${ba} b${bb} L${p}-Lloyd`, codec);
			if (ba === 3 && bb === 3 + (B >= 48 ? 1 : 0) && p === 4) safe[B] = codec;
		}
	}
	const r5 = (v) => Array.from(v, (x) => Math.round(x * 1e5) / 1e5);
	const out = {};
	for (const [B, codec] of Object.entries(safe)) out[`pcas-${B}`] = { kind: "pcag", bits: Number(B), space: "oklab", portrait: "stretch", comps: codec.sel.map((s, i) => ({ ch: "Lab"[s.c], k: s.k, bits: codec.bits[i], levels: r5(codec.levels[i]) })), gain: { bits: 2, levels: r5(codec.gains), appliesTo: "levels of every component except k=0" } };
	await writeFile(join(LAB, "layouts-safe.json"), JSON.stringify(out, null, 1));
}
