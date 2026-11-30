// NOTE: abandoned. The row-wise deviation below is dominated by legitimate smooth x-variation (fields with an even
// number of levels have no zero level, and the mean image has (u,0) terms), and the render is identical for portrait
// and landscape in box coordinates, so this does not isolate scallops. eval.mjs/sweep.mjs print the measure that
// replaced it: energy of the rendered L in cosine frequencies >= 1.5x the node count ("artefact x / y").
// Probe 4: scallop amplitude of the blob renderer. A target that only varies along y (a soft horizon) is encoded and
// rendered; any variation ALONG x in the render is an artefact of the blob compositing. Reported as the mean over rows
// of the standard deviation of Oklab L along the row, x100 (dE units), for a portrait (2:3) and a landscape (3:2) box,
// and the same with x and y swapped (a soft vertical edge).
//   bun bench/lab/tclow/probes/p04-scallop.mjs dct-d8 'R=[1.5,2]' 'Ry=[1.3,1.5,2]'
import { configs } from "../configs.mjs";
import { build } from "../gen.mjs";
import { rgbToLabPlanar } from "../lib.mjs";
const [name, ...rest] = process.argv.slice(2);
const axes = rest.map((a) => { const i = a.indexOf("="); return [a.slice(0, i), JSON.parse(a.slice(i + 1))]; });
const combos = axes.reduce((acc, [k, vs]) => acc.flatMap((c) => vs.map((v) => ({ ...c, [k]: v }))), [{}]);
const target = (w, h, vertical, pos) => {
	const lab = new Float64Array(3 * w * h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const t = vertical ? (x + 0.5) / w : (y + 0.5) / h;
		lab[y * w + x] = 0.72 - 0.4 / (1 + Math.exp(-(t - pos) / 0.05));
	}
	return lab;
};
function amplitude(codec, W, H, vertical) {
	let total = 0;
	const positions = [0.35, 0.5, 0.62];
	for (const pos of positions) {
		const s = 32 / Math.max(W, H);
		const w = Math.round(W * s), h = Math.round(H * s);
		const e = codec.encodeLab(target(w, h, vertical, pos), w, h);
		const lab = rgbToLabPlanar(codec.render(e.payload, W, H));
		let sum = 0;
		if (!vertical) for (let y = 0; y < H; y++) { let m = 0, v = 0; for (let x = 0; x < W; x++) m += lab[y * W + x] / W; for (let x = 0; x < W; x++) v += (lab[y * W + x] - m) ** 2 / W; sum += Math.sqrt(v) / H; }
		else for (let x = 0; x < W; x++) { let m = 0, v = 0; for (let y = 0; y < H; y++) m += lab[y * W + x] / H; for (let y = 0; y < H; y++) v += (lab[y * W + x] - m) ** 2 / H; sum += Math.sqrt(v) / W; }
		total += (sum * 100) / positions.length;
	}
	return total;
}
console.log("config                                   horizon: portrait landscape | vertical edge: portrait landscape");
for (const over of combos) {
	const codec = await build({ ...configs[name], ...over });
	console.log(`${name} ${JSON.stringify(over).padEnd(32)} ${amplitude(codec, 96, 144, false).toFixed(2).padStart(8)} ${amplitude(codec, 144, 96, false).toFixed(2).padStart(8)}   | ${amplitude(codec, 96, 144, true).toFixed(2).padStart(12)} ${amplitude(codec, 144, 96, true).toFixed(2).padStart(8)}`);
}
