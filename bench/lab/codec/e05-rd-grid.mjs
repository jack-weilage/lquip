// E05: quantised rate-distortion of node-grid codecs: L grid + lower-res a/b grids, scalar-quantised
// node values (Lloyd-Max trained on held-out images, or plain uniform), bilinear vs bicubic kernel,
// independent rounding vs coordinate descent. Also "DC + deltas" (as shipped) layouts.
import { encodeQuant, aggregate, fitAll, fmt, gridSet, labModel, lloyd, loadCorpus, loadTrain, makeModel, scoreCoefs, uniformLevelsIncl } from "./lib.mjs";

const images = await loadCorpus();
const train = await loadTrain("train", { limit: 400 });
const only = process.argv[2];

function run(label, model, levelsFor, bitsTotal) {
	const tc = fitAll(model, train, { fit: "ls", res: 32 });
	const K = tc[0].length;
	const levels = levelsFor(tc, K);
	const out = {};
	for (const mode of ["round", "cd1"]) {
		out[mode] = aggregate(images.map((img) => {
			const built = model.build(img.w32, img.h32, img.portrait);
			return scoreCoefs(model, img, encodeQuant(built, img.lab32, levels, { mode }).coefs);
		}));
	}
	console.log(`${String(bitsTotal).padStart(3)}b ${label.padEnd(40)} round ${fmt(out.round)} | cd1 ${fmt(out.cd1)}`);
}
/** Pooled Lloyd tables: one table per channel group. groups: [{count, bits}] in coefficient order. */
const pooledLloyd = (groups) => (tc) => {
	const levels = [];
	let o = 0;
	for (const g of groups) {
		const samples = [];
		for (const c of tc) for (let k = o; k < o + g.count; k++) samples.push(c[k]);
		const lv = lloyd(samples, 1 << g.bits);
		for (let k = 0; k < g.count; k++) levels.push(lv);
		o += g.count;
	}
	return levels;
};
const uniform = (groups) => () => groups.flatMap((g) => Array.from({ length: g.count }, () => uniformLevelsIncl(g.lo, g.hi, 1 << g.bits)));

const configs = [
	// [Lx, Ly, bitsL, Cx, Cy, bitsA, bitsB]
	[2, 2, 3, 1, 1, 4, 4], // 20
	[2, 2, 4, 1, 1, 2, 2], // 20
	[3, 2, 2, 1, 1, 4, 4], // 20
	[3, 2, 3, 1, 1, 1, 1], // 20
	[3, 2, 3, 1, 1, 3, 3], // 24
	[3, 2, 4, 1, 1, 4, 4], // 32
	[3, 2, 3, 2, 1, 3, 4], // 32
	[4, 3, 2, 1, 1, 4, 4], // 32
	[3, 3, 3, 1, 1, 2, 3], // 32
	[4, 3, 3, 1, 1, 3, 3], // 42
	[4, 3, 3, 1, 1, 6, 6], // 48
	[4, 3, 3, 2, 1, 3, 3], // 48
	[4, 3, 3, 2, 2, 2, 2], // 52
	[5, 4, 2, 1, 1, 4, 4], // 48
	[4, 3, 4, 2, 2, 2, 2], // 64
	[5, 4, 3, 1, 1, 2, 2], // 64
	[5, 3, 3, 2, 2, 2, 3], // 65
	[6, 4, 2, 2, 2, 2, 2], // 64
	[5, 4, 3, 2, 2, 2, 3], // 80
	[6, 4, 3, 2, 2, 3, 3], // 96
	[6, 4, 3, 3, 2, 2, 2], // 96
	[7, 5, 2, 3, 2, 2, 2], // 94
	[8, 6, 2, 2, 2, 2, 2], // 112
	[6, 4, 4, 3, 2, 2, 3], // 126
	[8, 6, 2, 3, 2, 2, 3], // 126
	[7, 5, 3, 2, 2, 3, 3], // 129
	[6, 5, 3, 3, 2, 3, 3], // 126
];
for (const [lx, ly, bl, cx, cy, ba, bb] of configs) {
	const total = lx * ly * bl + cx * cy * (ba + bb);
	if (only && !only.split(",").includes(String(total))) continue;
	const groups = [{ count: lx * ly, bits: bl }, { count: cx * cy, bits: ba }, { count: cx * cy, bits: bb }];
	for (const kernel of ["lin", "cub"]) {
		const model = labModel("g", gridSet(lx, ly, kernel), gridSet(cx, cy, kernel));
		run(`L${lx}x${ly}@${bl} ab${cx}x${cy}@${ba}/${bb} ${kernel} lloyd`, model, pooledLloyd(groups), total);
	}
	const model = labModel("g", gridSet(lx, ly, "lin"), gridSet(cx, cy, "lin"));
	const ug = [{ ...groups[0], lo: 0.12, hi: 0.95 }, { ...groups[1], lo: -0.06, hi: 0.07 }, { ...groups[2], lo: -0.07, hi: 0.1 }];
	run(`L${lx}x${ly}@${bl} ab${cx}x${cy}@${ba}/${bb} lin uniform`, model, uniform(ug), total);
}

// DC + deltas: flat L base (bd bits) + L grid of deltas (bl bits each), like the shipped layout.
for (const [lx, ly, bl, bd, ba, bb] of [[3, 2, 2, 2, 3, 3], [3, 2, 2, 4, 2, 2], [4, 3, 2, 4, 2, 2], [4, 3, 2, 4, 6, 6], [6, 4, 2, 4, 4, 4]]) {
	const total = lx * ly * bl + bd + ba + bb;
	if (only && !only.split(",").includes(String(total))) continue;
	const flat = gridSet(1, 1, "lin");
	const model = makeModel("dcdelta", [{ ch: 0, set: flat }, { ch: 0, set: gridSet(lx, ly, "lin") }, { ch: 1, set: flat }, { ch: 2, set: flat }]);
	// train: DC = mean L, deltas = node - mean (the LS problem is rank deficient, so build levels by hand)
	const nodeModel = labModel("n", gridSet(lx, ly, "lin"), flat);
	const levelsFor = () => {
		const tc = fitAll(nodeModel, train, { fit: "ls", res: 32 });
		const n = lx * ly;
		const dcs = [], deltas = [], as = [], bs = [];
		for (const c of tc) {
			let m = 0;
			for (let k = 0; k < n; k++) m += c[k] / n;
			dcs.push(m);
			for (let k = 0; k < n; k++) deltas.push(c[k] - m);
			as.push(c[n]);
			bs.push(c[n + 1]);
		}
		const ld = lloyd(deltas, 1 << bl);
		return [lloyd(dcs, 1 << bd), ...Array.from({ length: n }, () => ld), lloyd(as, 1 << ba), lloyd(bs, 1 << bb)];
	};
	const levels = levelsFor();
	const out = {};
	for (const mode of ["round", "cd1"]) {
		out[mode] = aggregate(images.map((img) => {
			const built = model.build(img.w32, img.h32, img.portrait);
			// initial continuous solution: DC = mean of nodes
			const nb = nodeModel.build(img.w32, img.h32, img.portrait);
			const nc = fitAll(nodeModel, [img], { fit: "ls", res: 32 })[0];
			const n = lx * ly;
			let m = 0;
			for (let k = 0; k < n; k++) m += nc[k] / n;
			const init = Float64Array.of(m, ...Array.from({ length: n }, (_, k) => nc[k] - m), nc[n], nc[n + 1]);
			void nb;
			return scoreCoefs(model, img, encodeQuant(built, img.lab32, levels, { mode, cont: init }).coefs);
		}));
	}
	console.log(`${String(total).padStart(3)}b DC@${bd}+L${lx}x${ly}Δ@${bl} ab@${ba}/${bb} lin lloyd`.padEnd(45), `round ${fmt(out.round)} | cd1 ${fmt(out.cd1)}`);
}
