// E17: one fixed coefficient->node matrix for every aspect ratio (what a CSS decoder would hold)
// vs per-aspect matrices and transposed node grids for portraits. Also exports decoder tables.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LAB, aggregate, fastScore, fmt, labPlanarToRgb, loadCorpus } from "./lib.mjs";
import { instantiate, layouts } from "./oracle.mjs";
const images = await loadCorpus();
const run = (key, opts) => {
	const inst = instantiate(layouts[key], opts);
	const res = aggregate(images.map((img) => { const r = inst.fit(img); return fastScore(img, labPlanarToRgb(r(img.w32, img.h32)), labPlanarToRgb(r(img.w64, img.h64))); }));
	return { res, inst };
};
const r4 = (v) => Array.from(v, (x) => Math.round(x * 1e4) / 1e4);
const list = process.argv[2] === "safe" ? [["pcas-20", [4, 3], [1, 1]], ["pcas-20", [5, 4], [1, 1]], ["pcas-32", [6, 4], [2, 2]], ["pcas-48", [6, 4], [2, 2]], ["pcas-48", [8, 6], [2, 2]], ["pcas-64", [8, 6], [2, 2]], ["pcas-96", [8, 6], [2, 2]], ["pcas-96", [12, 8], [2, 2]], ["pcas-128", [12, 8], [3, 2]]] : [["pcag-20", [4, 3], [1, 1]], ["pcag-20", [5, 4], [1, 1]], ["pcag-20", [5, 4], [2, 2]], ["pcag-32", [6, 4], [2, 2]], ["pcag-48", [6, 4], [2, 2]], ["pcag-48", [8, 6], [2, 2]], ["pcag-64", [8, 6], [2, 2]], ["pcag-96", [8, 6], [2, 2]], ["pcag-96", [12, 8], [2, 2]], ["pcag-128", [12, 8], [3, 2]], ["dctg-48", [8, 6], [2, 2]]];
for (const [key, L, C] of list) {
	const nodes = { L, C };
	const ideal = run(key, {});
	const a = run(key, { nodes, nodeOpts: { transpose: true, fixed: false } });
	const b = run(key, { nodes, nodeOpts: { transpose: false, fixed: false } });
	const c = run(key, { nodes, nodeOpts: { transpose: false, fixed: true } });
	console.log(`${key} nodes L ${L.join("x")} ab ${C.join("x")} | ideal ${ideal.res.dE.toFixed(2)} | per-aspect matrix, transposed nodes for portrait ${a.res.dE.toFixed(2)} | per-aspect, stretched ${b.res.dE.toFixed(2)} | ONE fixed matrix, stretched: ${fmt(c.res)}`);
	// export the decoder tables for the fixed matrix
	const M = c.inst.model.nodeMatrix(63, 42, false);
	const layout = layouts[key];
	const table = {
		key, bits: layout.bits, nodesL: L, nodesC: C,
		note: "node colour (Oklab) = mean + sum_k value_k * matrix_k ; value_k = levels_k[index_k] * (k is non-DC ? gain : 1). Nodes are cell-centred ((i+.5)/R, (j+.5)/S), row-major, bilinear interpolation with clamped edges. Same matrix for every aspect ratio.",
		gain: layout.gain?.levels ?? null,
		mean: { L: r4(M.mean[0]), a: r4(M.mean[1]), b: r4(M.mean[2]) },
		comps: layout.comps.map((comp, k) => ({ ch: comp.ch, k: comp.k ?? null, u: comp.u ?? null, v: comp.v ?? null, bits: comp.bits, gainApplies: (comp.k ?? comp.d) !== 0, levels: comp.levels, nodes: r4(M.comps[k][{ L: 0, a: 1, b: 2 }[comp.ch]]) })),
	};
	await writeFile(join(LAB, `decoder-${key}-n${L.join("x")}-c${C.join("x")}.json`), JSON.stringify(table));
}
