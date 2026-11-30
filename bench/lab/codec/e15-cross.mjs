// E15: quantised "cross" model: L(x,y) = f(x) + g(y) (two crossed 1-D gradients) + flat a,b.
// f nodes carry absolute L, g nodes carry deltas. Lloyd tables trained on held-out images.
import { aggregate, encodeQuant, fitLS, fmt, gridSet, lloyd, loadCorpus, loadTrain, makeModel, scoreCoefs } from "./lib.mjs";
const images = await loadCorpus();
const train = await loadTrain("train", { limit: 400 });
const flat = gridSet(1, 1, "lin");
for (const [nx, ny, bf, bg, ba, bb] of [[3, 2, 3, 3, 2, 3], [4, 3, 2, 2, 3, 3], [4, 3, 3, 2, 2, 3], [4, 3, 3, 3, 2, 2], [5, 3, 3, 3, 4, 4], [6, 4, 3, 2, 3, 3], [6, 4, 3, 3, 1, 1], [6, 4, 4, 3, 4, 4], [8, 6, 3, 3, 3, 3], [8, 6, 4, 3, 4, 4]]) {
	const parts = [{ ch: 0, set: gridSet(nx, 1, "lin", { transpose: false }) }, { ch: 0, set: gridSet(1, ny, "lin", { transpose: false }) }, { ch: 1, set: flat }, { ch: 2, set: flat }];
	const model = makeModel("cross", parts);
	const cont = (img) => {
		const built = model.build(img.w32, img.h32, img.portrait);
		const c = fitLS(built, img.lab32); // rank deficient by one constant: move the mean of g into f
		let m = 0;
		for (let j = 0; j < ny; j++) m += c[nx + j] / ny;
		for (let i = 0; i < nx; i++) c[i] += m;
		for (let j = 0; j < ny; j++) c[nx + j] -= m;
		return c;
	};
	const tc = train.map(cont);
	const pooled = (from, count, bits) => lloyd(tc.flatMap((c) => Array.from(c.subarray(from, from + count))), 1 << bits);
	const lf = pooled(0, nx, bf), lg = pooled(nx, ny, bg);
	const levels = [...Array(nx).fill(lf), ...Array(ny).fill(lg), pooled(nx + ny, 1, ba), pooled(nx + ny + 1, 1, bb)];
	const res = {};
	for (const mode of ["round", "cd1"]) res[mode] = aggregate(images.map((img) => scoreCoefs(model, img, encodeQuant(model.build(img.w32, img.h32, img.portrait), img.lab32, levels, { mode, cont: cont(img) }).coefs)));
	console.log(`${nx * bf + ny * bg + ba + bb}b cross f(x) ${nx}@${bf} + g(y) ${ny}@${bg} + ab@${ba}/${bb} | round ${fmt(res.round)} | joint ${fmt(res.cd1)}`);
}
