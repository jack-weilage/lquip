// E02: UNQUANTISED grids: what does the interpolation kernel, node placement, fitting method and
// interpolation colour space cost? (all channels at the same resolution)
import { aggregate, dctRect, dctSet, evalContinuous, fastScore, fitLS, fmt, gridSet, labModel, loadCorpus, reconstruct } from "./lib.mjs";

const images = await loadCorpus();
const shapes = [[2, 2], [3, 2], [4, 3], [6, 4], [8, 6], [12, 8]];
const kernels = ["box", "lin", "linc", "smooth", "cub", "cubc", "bsp", "bspc", "gauss0.5", "gauss0.7", "cos"];

function planarRgb(rgb) {
	const P = rgb.length / 3;
	const out = new Float64Array(3 * P);
	for (let p = 0; p < P; p++) for (let c = 0; c < 3; c++) out[c * P + p] = rgb[3 * p + c];
	return out;
}
function toRgb8(planar) {
	const P = planar.length / 3;
	const out = new Uint8Array(3 * P);
	for (let p = 0; p < P; p++) for (let c = 0; c < 3; c++) out[3 * p + c] = Math.max(0, Math.min(255, Math.round(planar[c * P + p])));
	return out;
}
/** LS fit and interpolation done in gamma sRGB instead of Oklab. */
function evalSrgb(model, images) {
	return aggregate(images.map((img) => {
		const coefs = fitLS(model.build(img.w32, img.h32, img.portrait), planarRgb(img.ref32));
		return fastScore(img, toRgb8(reconstruct(model.build(img.w32, img.h32, img.portrait), coefs)), toRgb8(reconstruct(model.build(img.w64, img.h64, img.portrait), coefs)));
	}));
}

console.log("shape kernel | LS-oklab | L1-oklab | LS-srgb");
for (const [nx, ny] of shapes) {
	for (const kernel of kernels) {
		const set = kernel === "cos" ? dctSet(dctRect(nx, ny)) : gridSet(nx, ny, kernel);
		const model = labModel(`${nx}x${ny}-${kernel}`, set, set);
		const ls = evalContinuous(model, images, { fit: "ls" });
		const l1 = nx * ny <= 48 ? evalContinuous(model, images, { fit: "l1" }) : null;
		const srgb = evalSrgb(model, images);
		console.log(`${nx}x${ny} ${kernel.padEnd(9)} | ${fmt(ls)} | ${l1 ? fmt(l1) : "-"} | ${fmt(srgb)}`);
	}
}
