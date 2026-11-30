// Oracle methods (not CSS) for the harness, driven by layouts.json.
//   makeOracle("pca-48")                       ideal continuous reconstruction
//   makeOracle("pca-48", { nodes: { L: [8, 6], C: [2, 2] } })   through bilinear render nodes
//   makeOracle("pca-48", { mode: "round" })    independent rounding instead of joint optimisation
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { basis, dctModel, pcaModel } from "./bases.mjs";
import { bcEncode, bcReconstruct } from "./e10-endpoints.mjs";
import { LAB, centres, cholSolve, combSet, encodeQuant, gridSet, kernel1d, labModel, labPlanarToRgb, makeModel, prepareImage, reconstruct, toRender } from "./lib.mjs";
import { nodeModel } from "./nodes.mjs";

export const layouts = { ...JSON.parse(await readFile(join(LAB, "layouts.json"), "utf8")), ...JSON.parse(await readFile(join(LAB, "layouts-safe.json"), "utf8").catch(() => "{}")) };
const CH = { L: 0, a: 1, b: 2 };

/** Returns { model, encode(img) -> coefs } for a transform or grid layout. */
export function instantiate(layout, { nodes, nodeOpts, cross, mode = "cd1" } = {}) {
	if (layout.kind === "bc") {
		const spec = { nx: layout.nx, ny: layout.ny, wBits: layout.wBits, eBits: layout.eBits };
		return {
			fit(img) {
				const enc = bcEncode(spec, img.lab32, img.w32, img.h32, img.portrait, { joint: mode !== "round" });
				return (w, h) => bcReconstruct(spec, enc, w, h, img.portrait);
			},
		};
	}
	let model;
	let levels;
	let gains = null;
	let isDc = null;
	if (layout.kind === "grid") {
		model = labModel("grid", gridSet(...layout.L, "lin"), gridSet(...layout.C, "lin"));
		const nL = layout.L[0] * layout.L[1];
		const nC = layout.C[0] * layout.C[1];
		levels = [...Array(nL).fill(layout.levels.L), ...Array(nC).fill(layout.levels.a), ...Array(nC).fill(layout.levels.b)].map((l) => Float64Array.from(l));
	} else {
		const sel = layout.comps.map((c) => (layout.kind.startsWith("dct") ? { c: CH[c.ch], d: c.d } : { c: CH[c.ch], k: c.k }));
		model = layout.kind.startsWith("dct") ? dctModel("dct", sel) : pcaModel("pca", sel);
		levels = layout.comps.map((c) => Float64Array.from(c.levels));
		if (layout.gain) {
			gains = layout.gain.levels;
			isDc = layout.comps.map((c) => (c.k ?? c.d) === 0);
		}
		if (nodes) model = nodeModel(model, nodes, nodeOpts);
		if (cross) model = crossModel(layout, cross);
	}
	void basis;
	return {
		model,
		fit(img) {
			const built = model.build(img.w32, img.h32, img.portrait);
			let best;
			for (const gain of gains ?? [1]) {
				const lv = gains ? levels.map((l, i) => (isDc[i] ? l : l.map((v) => v * gain))) : levels;
				const e = encodeQuant(built, img.lab32, lv, { mode });
				if (mode === "round") {
					// rounding has no cost; compute one so that the gain can be chosen
					const r = reconstruct(built, e.coefs);
					let s = 0;
					for (let i = 0; i < r.length; i++) s += (r[i] - img.lab32[i]) ** 2;
					e.cost = s;
				}
				if (!best || e.cost < best.cost) best = e;
			}
			return (w, h) => reconstruct(model.build(w, h, img.portrait), best.coefs);
		},
	};
}
/**
 * "Two crossed gradients" renderer for layouts whose luma components are all (u,0) or (0,v) cosines and
 * whose chroma is flat: L(x,y) = f(x) + g(y), f on cross.x bilinear nodes, g on cross.y bilinear nodes.
 */
export function crossModel(layout, cross) {
	const proj = (n, u) => {
		// least-squares fit of sqrt(2)cos(pi u t) (or 1) by n cell-centred bilinear nodes
		const m = 96;
		const ts = centres(m);
		const G = kernel1d("lin", n, ts);
		const target = ts.map((t) => (u ? Math.SQRT2 * Math.cos(Math.PI * u * t) : 1));
		const A = new Float64Array(n * n);
		const b = new Float64Array(n);
		for (let i = 0; i < n; i++) {
			for (let p = 0; p < m; p++) b[i] += G[i][p] * target[p];
			for (let j = 0; j < n; j++) for (let p = 0; p < m; p++) A[i * n + j] += G[i][p] * G[j][p];
			A[i * n + i] += 1e-9;
		}
		return cholSolve(A, b, n);
	};
	const fx = gridSet(cross.x, 1, "lin", { transpose: false });
	const gy = gridSet(1, cross.y, "lin", { transpose: false });
	const flat = gridSet(1, 1, "lin");
	const parts = layout.comps.map((c) => {
		if (c.ch !== "L") {
			if (c.u || c.v) throw new Error("cross render needs flat chroma");
			return { ch: CH[c.ch], set: flat };
		}
		if (c.u && c.v) throw new Error("cross render needs separable luma components");
		return c.u ? { ch: 0, set: combSet(fx, [proj(cross.x, c.u)]) } : { ch: 0, set: combSet(gy, [proj(cross.y, c.v)]) };
	});
	// mean image: only its separable luma part and the DC of a, b are kept
	const D = basis.list.length;
	const mean = (w, h, portrait) => {
		const P = w * h;
		const out = new Float64Array(3 * P);
		basis.list.forEach(([u, v], d) => {
			const m = basis.mean[d];
			if (!m || (u && v)) return;
			const img = u ? combSet(fx, [proj(cross.x, u)])(w, h, portrait)[0] : combSet(gy, [proj(cross.y, v)])(w, h, portrait)[0];
			for (let p = 0; p < P; p++) out[p] += m * img[p];
		});
		out.fill(basis.mean[D], P, 2 * P);
		out.fill(basis.mean[2 * D], 2 * P, 3 * P);
		return out;
	};
	return makeModel("cross", parts, mean);
}
export function makeOracle(key, opts = {}) {
	const layout = layouts[key];
	if (!layout) throw new Error(`no layout ${key}`);
	const inst = instantiate(layout, opts);
	const suffix = (opts.nodes ? `-n${opts.nodes.L.join("x")}` : "") + (opts.cross ? `-x${opts.cross.x}y${opts.cross.y}` : "") + (opts.mode === "round" ? "-round" : "");
	const bilinear = layout.kind === "grid" || layout.kind === "bc" || opts.nodes || opts.cross;
	return {
		id: `lab-codec-${key}${suffix}`,
		bits: layout.bits,
		description: `codec oracle (not CSS): ${key}, ${layout.bits} bits, ${opts.mode === "round" ? "independent rounding" : "joint L1 coordinate descent"}, ${opts.cross ? `rendered as two crossed 1-D gradients f(x)+g(y) with ${opts.cross.x}+${opts.cross.y} bilinear stops, flat chroma` : opts.nodes ? `rendered via bilinear nodes L ${opts.nodes.L.join("x")} / ab ${opts.nodes.C.join("x")}` : bilinear ? "bilinear node interpolation" : "ideal continuous basis"}`,
		async renderPixels(imagePath, width, height) {
			const img = await prepareImage(imagePath);
			const recon = inst.fit(img);
			const div = bilinear ? 2 : 4;
			const w = Math.round(width / div);
			const h = Math.round(height / div);
			return toRender(labPlanarToRgb(recon(w, h)), w, h, width, height);
		},
	};
}
