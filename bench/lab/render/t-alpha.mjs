// t-alpha.mjs: svgkey noise vs placeholder alpha (model-vs-render error and Laplacian noise)
import sharp from "sharp";
import { loadCorpus, renderInBrowser, serializePayload } from "../../lib/harness.mjs";
import { dims, loadPx, predict, solve } from "./lib.mjs";
import { make } from "./prims.mjs";
const images = await loadCorpus(["kodim23", "kodim04", "p-wide-1", "kodim15"]);
for (const alpha of ["80", "cc", "f0", "fe"]) {
	const m = make("svgkey", 6, 4, { sigma: 0.5, alpha, solve: true });
	const payloads = [];
	for (const im of images) payloads.push(serializePayload(await m.encode(im.path, { sharp })));
	const { renders } = await renderInBrowser({ css: m.css, element: "img" }, images, payloads);
	let sum = 0, n = 0, max = 0, lapS = 0;
	for (let i = 0; i < images.length; i++) {
		const im = images[i];
		const got = await sharp(renders[i]).removeAlpha().raw().toBuffer();
		const px = await loadPx(sharp, im.path, 48);
		const [c, r] = dims(px.portrait, 6, 4);
		const want = predict(im.renderWidth, im.renderHeight, c * r, m.model(c, r, px), solve(px, c * r, m.model(c, r, px)));
		for (let k = 0; k < got.length; k++) { const d = Math.abs(got[k] - want[k]); sum += d; n++; if (d > max) max = d; }
		const w = im.renderWidth, h = im.renderHeight; const lap = [];
		for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const g = (j) => got[j * 3 + 1]; const j = y * w + x; lap.push(Math.abs(4 * g(j) - g(j - 1) - g(j + 1) - g(j - w) - g(j + w))); }
		lap.sort((a, b) => a - b); lapS += lap[Math.floor(lap.length * 0.99)];
	}
	console.log(`alpha #${alpha}: model-vs-render mean ${(sum / n).toFixed(2)} max ${max}; lap99(G) ${(lapS / images.length).toFixed(2)}`);
}
process.exit(0);
