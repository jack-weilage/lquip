// E11: how many bilinear render nodes does a transform codec need? PCA codec at several budgets,
// rendered through R×S luma nodes and Rc×Sc chroma nodes (bilinear), vs the ideal continuous basis.
// "mismatch": encoded against the ideal basis; "joint": encoded against the node-rendered basis.
import { aggregate, encodeQuant, fmt, loadCorpus, scoreCoefs } from "./lib.mjs";
import { nodeModel } from "./nodes.mjs";
import { buildCodec, trainDct } from "./rd.mjs";

const images = await loadCorpus();
const rows = await trainDct();
const budgets = (process.argv[2] ?? "20,48,96").split(",").map(Number);
const grids = [[3, 2], [4, 3], [5, 4], [6, 4], [8, 6], [12, 8]];
for (const B of budgets) {
	const codec = buildCodec("pca", rows, B, { chromaWeight: 2 });
	const ideal = images.map((img) => encodeQuant(codec.model.build(img.w32, img.h32, img.portrait), img.lab32, codec.levels, { mode: "cd1" }).coefs);
	console.log(`${B}b ideal continuous basis          | ${fmt(aggregate(images.map((img, i) => scoreCoefs(codec.model, img, ideal[i]))))}`);
	for (const g of grids) {
		for (const c of [[2, 2], [3, 2], g]) {
			if (c !== g && (c[0] > g[0] || B < 48 && c[0] > 2)) continue;
			const line = [];
			for (const mode of ["point", "ls"]) {
				const nm = nodeModel(codec.model, { L: g, C: c }, { mode });
				line.push(`${mode} mismatch ${aggregate(images.map((img, i) => scoreCoefs(nm, img, ideal[i]))).dE.toFixed(2)}`);
				if (mode === "ls") {
					const joint = aggregate(images.map((img) => scoreCoefs(nm, img, encodeQuant(nm.build(img.w32, img.h32, img.portrait), img.lab32, codec.levels, { mode: "cd1" }).coefs)));
					line.push(`joint ${fmt(joint)}`);
				}
			}
			console.log(`${B}b nodes L ${g.join("x")} ab ${c.join("x")} (${g[0] * g[1] + 2 * c[0] * c[1]} node values × K=${codec.sel.length}) | ${line.join(" | ")}`);
		}
	}
}
