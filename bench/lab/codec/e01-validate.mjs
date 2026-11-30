// E01: validate the fast metric path against the real harness, and reproduce the grid oracles.
import sharp from "sharp";
import { aggregate, exactScore, evalContinuous, fastScore, fitLS, fmt, gridSet, labModel, labPlanarToRgb, loadCorpus, reconstruct, scoreCoefs } from "./lib.mjs";

const images = await loadCorpus();
console.log(images.length, "images");

// (a) the harness oracle (box downsample by sharp + sharp cubic) scored through my fast path
for (const [c, r] of [[3, 2], [6, 4]]) {
	const fast = [];
	const exact = [];
	for (const img of images) {
		const [gx, gy] = img.portrait ? [r, c] : [c, r];
		const small = await sharp(img.path).resize({ width: gx, height: gy, fit: "fill" }).png().toBuffer();
		const up = async (w, h) => new Uint8Array(await sharp(small).removeAlpha().resize({ width: w, height: h, fit: "fill", kernel: "cubic" }).raw().toBuffer());
		fast.push(fastScore(img, await up(img.w32, img.h32), await up(img.w64, img.h64)));
		const w = Math.round(img.renderWidth / 4), h = Math.round(img.renderHeight / 4);
		exact.push(await exactScore(img, await up(w, h), w, h));
	}
	console.log(`oracle ${c}x${r} sharp-cubic  fast: ${fmt(aggregate(fast))}`);
	console.log(`oracle ${c}x${r} sharp-cubic exact: ${fmt(aggregate(exact))}`);
}

// (b) my own Catmull-Rom grid in Oklab with LS-fitted nodes: fast vs exact
const model = labModel("grid3x2cub", gridSet(3, 2, "cub"), gridSet(3, 2, "cub"));
const fast = [];
const exact = [];
for (const img of images) {
	const built = model.build(img.w32, img.h32, img.portrait);
	const coefs = fitLS(built, img.lab32);
	fast.push(scoreCoefs(model, img, coefs));
	const w = Math.round(img.renderWidth / 4), h = Math.round(img.renderHeight / 4);
	exact.push(await exactScore(img, labPlanarToRgb(reconstruct(model.build(w, h, img.portrait), coefs)), w, h));
}
console.log(`LS-fit 3x2 cubic Oklab  fast: ${fmt(aggregate(fast))}`);
console.log(`LS-fit 3x2 cubic Oklab exact: ${fmt(aggregate(exact))}`);
console.log("L1 fit:", fmt(evalContinuous(model, images, { fit: "l1" })));
