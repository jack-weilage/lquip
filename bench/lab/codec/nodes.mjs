// Turns any linear model into "what a CSS decoder can render": the reconstruction is evaluated on a
// small R×S node grid (a constant matrix: coefficients -> node colours) and the nodes are then
// interpolated bilinearly. Luma and chroma may use different node grids.
import { centres, cholSolve, gridSet, kernel1d } from "./lib.mjs";

function canonical(w, h) {
	const s = 64 / Math.max(w, h);
	return [Math.max(2, Math.round(w * s)), Math.max(2, Math.round(h * s))];
}
/** LS projection of a P-length image onto grid basis images G (array of P-length). */
function project(G, img) {
	const n = G.length;
	const A = new Float64Array(n * n);
	const b = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		let s = 0;
		for (let p = 0; p < img.length; p++) s += G[i][p] * img[p];
		b[i] = s;
		for (let j = i; j < n; j++) {
			let q = 0;
			for (let p = 0; p < img.length; p++) q += G[i][p] * G[j][p];
			A[i * n + j] = q;
			A[j * n + i] = q;
		}
	}
	for (let i = 0; i < n; i++) A[i * n + i] += 1e-9;
	return cholSolve(A, b, n);
}
/** Point samples at the node centres (bilinear sampling of the image at those positions). */
function sample(img, w, h, cx, cy) {
	const out = new Float64Array(cx * cy);
	const kx = kernel1d("lin", w, centres(cx));
	const ky = kernel1d("lin", h, centres(cy));
	for (let iy = 0; iy < cy; iy++) for (let ix = 0; ix < cx; ix++) {
		let s = 0;
		for (let y = 0; y < h; y++) {
			const wy = ky[y][iy];
			if (!wy) continue;
			for (let x = 0; x < w; x++) if (kx[x][ix]) s += wy * kx[x][ix] * img[y * w + x];
		}
		out[iy * cx + ix] = s;
	}
	return out;
}
/**
 * grids: { L: [R, S], C: [Rc, Sc] }, mode: "ls" (least-squares node matrix) | "point" (sampled at node centres)
 * kernel: interpolation between nodes ("lin" = bilinear, cell-centred nodes with clamped edges)
 */
export function nodeModel(model, grids, { mode = "ls", kernel = "lin", transpose = true, fixed = false } = {}) {
	const gs = (dims) => gridSet(...dims, kernel, { transpose });
	const cache = new Map();
	const matrices = new Map();
	return {
		name: `${model.name}@nodes`,
		/** node matrix for this aspect: per component, { plane, nodes } */
		nodeMatrix(w, h, portrait) {
			// fixed: one matrix (computed for a 3:2 landscape frame) reused for every aspect ratio
			const [cw, ch] = fixed ? [63, 42] : canonical(w, h);
			if (fixed) portrait = false;
			const key = `${cw}x${ch}${portrait ? "p" : ""}`;
			if (matrices.has(key)) return matrices.get(key);
			const base = model.build(cw, ch, portrait);
			const P = cw * ch;
			const sets = [gs(grids.L), gs(grids.C), gs(grids.C)].map((s) => s(cw, ch, portrait));
			const dims = [grids.L, grids.C, grids.C].map(([a, b]) => (portrait && transpose ? [b, a] : [a, b]));
			const toNodes = (vec) => [0, 1, 2].map((c) => {
				const plane = vec.subarray(c * P, (c + 1) * P);
				return mode === "ls" ? project(sets[c], plane) : sample(plane, cw, ch, dims[c][0], dims[c][1]);
			});
			const out = { comps: base.Phi.map(toNodes), mean: base.mean ? toNodes(base.mean) : null, planes: base.planes };
			matrices.set(key, out);
			return out;
		},
		build(w, h, portrait) {
			const key = `${w}x${h}${portrait ? "p" : ""}`;
			if (cache.has(key)) return cache.get(key);
			const M = this.nodeMatrix(w, h, portrait);
			const P = w * h;
			const sets = [gs(grids.L), gs(grids.C), gs(grids.C)].map((s) => s(w, h, portrait));
			const render = (nodes, planes) => {
				const v = new Float64Array(3 * P);
				for (const c of planes) {
					const n = nodes[c];
					for (let i = 0; i < n.length; i++) {
						if (!n[i]) continue;
						const g = sets[c][i];
						for (let p = 0; p < P; p++) v[c * P + p] += n[i] * g[p];
					}
				}
				return v;
			};
			const built = { K: M.comps.length, Phi: M.comps.map((n, k) => render(n, M.planes[k])), mean: M.mean ? render(M.mean, [0, 1, 2]) : null, P, planes: M.planes };
			cache.set(key, built);
			return built;
		},
	};
}
