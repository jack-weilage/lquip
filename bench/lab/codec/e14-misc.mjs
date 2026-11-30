// E14: (a) where the shipped 20 bits go: flat-colour references and the shipped base-colour quantiser,
// (b) additively separable model f(x)+g(y) (two crossed 1-D gradients), (c) gamut clipping frequency.
import { aggregate, evalContinuous, fastScore, fmt, gridSet, labModel, labPlanarToRgb, labToLin, loadCorpus, makeModel, uniformLevelsIncl, encodeQuant, scoreCoefs } from "./lib.mjs";
import { instantiate, layouts } from "./oracle.mjs";
const images = await loadCorpus();
const flat = labModel("flat", gridSet(1, 1, "lin"), gridSet(1, 1, "lin"));
console.log("flat colour, unquantised LS (mean colour)  |", fmt(evalContinuous(flat, images, { fit: "ls" })));
console.log("flat colour, unquantised L1 (median-like)  |", fmt(evalContinuous(flat, images, { fit: "l1" })));
// shipped base quantiser: L = 0.2+ll/3*0.6 (2b), a = aaa/8*0.7-0.35 (3b), b = (bbb+1)/8*0.7-0.35 (3b)
const shipped = [Float64Array.from({ length: 4 }, (_, i) => 0.2 + (i / 3) * 0.6), Float64Array.from({ length: 8 }, (_, i) => (i / 8) * 0.7 - 0.35), Float64Array.from({ length: 8 }, (_, i) => ((i + 1) / 8) * 0.7 - 0.35)];
const q = (levels) => aggregate(images.map((img) => scoreCoefs(flat, img, encodeQuant(flat.build(img.w32, img.h32, img.portrait), img.lab32, levels, { mode: "cd1" }).coefs)));
console.log("flat colour, shipped 8-bit base quantiser  |", fmt(q(shipped)));
console.log("flat colour, 8 bits L3 a2 b3 sane ranges   |", fmt(q([uniformLevelsIncl(0.2, 0.9, 8), uniformLevelsIncl(-0.03, 0.04, 4), uniformLevelsIncl(-0.05, 0.08, 8)])));
console.log("flat colour, 12 bits L5 a3 b4 sane ranges  |", fmt(q([uniformLevelsIncl(0.1, 0.98, 32), uniformLevelsIncl(-0.06, 0.08, 8), uniformLevelsIncl(-0.08, 0.11, 16)])));
// shipped information layout, ideal rendering: 2-bit L base on the shipped levels + six 2-bit deltas + shipped ab levels
{
	const f = gridSet(1, 1, "lin");
	const model = makeModel("shipped-info", [{ ch: 0, set: f }, { ch: 0, set: gridSet(3, 2, "lin") }, { ch: 1, set: f }, { ch: 2, set: f }]);
	for (const [label, d] of [["±0.3", 0.3], ["±0.2", 0.2], ["±0.12", 0.12]]) {
		const levels = [shipped[0], ...Array.from({ length: 6 }, () => uniformLevelsIncl(-d, d, 4)), shipped[1], shipped[2]];
		for (const mode of ["cd1"]) console.log(`shipped quantiser tables (base L 2b, ab 3b+3b on ±0.35) + 3x2 L deltas 2b ${label}, bilinear, joint | ${fmt(aggregate(images.map((img) => { const b = model.build(img.w32, img.h32, img.portrait); const init = new Float64Array(b.K); init[0] = 0.5; return scoreCoefs(model, img, encodeQuant(b, img.lab32, levels, { mode, cont: init }).coefs); })))}`);
	}
}
// additively separable luma
for (const [nx, ny] of [[3, 2], [4, 3], [6, 4], [8, 6], [12, 8]]) {
	const f = gridSet(1, 1, "lin");
	const m = makeModel("sep", [{ ch: 0, set: gridSet(nx, 1, "lin", { transpose: false }) }, { ch: 0, set: gridSet(1, ny, "lin", { transpose: false }) }, { ch: 1, set: f }, { ch: 2, set: f }]);
	console.log(`L = f(x) [${nx} nodes] + g(y) [${ny} nodes], flat ab (${nx + ny - 1 + 2} DOF) | ${fmt(evalContinuous(m, images, { fit: "l1" }))}`);
	const m2 = makeModel("sep3", [0, 1, 2].flatMap((ch) => [{ ch, set: gridSet(nx, 1, "lin", { transpose: false }) }, { ch, set: gridSet(1, ny, "lin", { transpose: false }) }]));
	console.log(`Lab = f(x) + g(y) all channels (${3 * (nx + ny - 1)} DOF)            | ${fmt(evalContinuous(m2, images, { fit: "l1" }))}`);
}
// gamut clipping frequency for a mid-rate codec
{
	const inst = instantiate(layouts["pcag-48"]);
	let clipped = 0, total = 0;
	for (const img of images) {
		const lab = inst.fit(img)(img.w32, img.h32);
		const P = img.w32 * img.h32;
		for (let p = 0; p < P; p++) {
			const rgb = labToLin(lab[p], lab[p + P], lab[p + 2 * P]);
			if (rgb.some((v) => v < -0.002 || v > 1.002)) clipped++;
			total++;
		}
	}
	console.log(`pcag-48: ${((100 * clipped) / total).toFixed(2)}% of reconstructed pixels fall outside sRGB and are clipped`);
}
void fastScore; void labPlanarToRgb;
