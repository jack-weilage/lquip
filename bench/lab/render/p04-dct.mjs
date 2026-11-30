// p04: validate difference-blend cosine synthesis against the float model.
import sharp from "sharp";
import { loadCorpus, renderInBrowser, serializePayload } from "../../lib/harness.mjs";
import { basisList, fitDct, makeDct, predictDct } from "./dct.mjs";
import { dims, loadPx } from "./lib.mjs";
const images = await loadCorpus(["kodim23", "kodim04", "p-wide-1", "kodim15", "kodim20"]);
for (const [nx, ny, set, o] of [[4, 3, "rect", { balanced: false }], [4, 3, "rect", {}], [6, 4, "rect", { balanced: false }], [6, 4, "rect", {}], [8, 6, "tri", {}]]) {
	const m = makeDct(nx, ny, set, o);
	const payloads = [], alphas = [];
	for (const im of images) { const e = await m.encode(im.path, { sharp }); alphas.push(e._alpha.toFixed(2) + "/b" + e._beta.toFixed(2)); payloads.push(serializePayload({ style: e.style })); }
	const { renders, errors } = await renderInBrowser({ css: m.css, element: "img" }, images, payloads);
	const res = [];
	for (let i = 0; i < images.length; i++) {
		const im = images[i];
		const got = await sharp(renders[i]).removeAlpha().raw().toBuffer();
		const px = await loadPx(sharp, im.path, 48);
		const [cx, cy] = dims(px.portrait, nx, ny);
		const basis = basisList(cx, cy, set);
		const want = predictDct(im.renderWidth, im.renderHeight, fitDct(px, basis), basis);
		let sum = 0, max = 0;
		for (let k = 0; k < got.length; k++) { const d = Math.abs(got[k] - want[k]); sum += d; if (d > max) max = d; }
		res.push(`${im.name} a=${alphas[i]}: mean ${(sum / got.length).toFixed(2)} max ${max}`);
		if (i === 0) await sharp(renders[i]).toFile(new URL(`./out-p04-${nx}x${ny}${set}${o.balanced === false ? "u" : "b"}.png`, import.meta.url).pathname);
	}
	console.log(`dct ${nx}x${ny} ${set} ${JSON.stringify(o)} layers ${m.layers}: ${res.join(" | ")} ${errors.join(";")}`);
}
process.exit(0);
