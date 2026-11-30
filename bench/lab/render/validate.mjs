// validate.mjs: compares each primitive's JS forward model with the real Chromium render.
// usage: bun bench/lab/render/validate.mjs
import sharp from "sharp";
import { loadCorpus, renderInBrowser, serializePayload } from "../../lib/harness.mjs";
import { dims, loadPx, predict, solve } from "./lib.mjs";
import { make } from "./prims.mjs";

const specs = (process.argv[2] ? JSON.parse(process.argv[2]) : [
	["cells", 4, 3, {}],
	["svgkey", 4, 3, { sigma: 0.5 }],
	["backdrop", 4, 3, { sigma: 0.5, edge: "mirror" }],
	["backdrop", 4, 3, { sigma: 0.5, edge: "clamp" }],
	["backdrop", 4, 3, { sigma: 0.5, edge: "renorm" }],
	["bilin", 4, 3, {}],
	["bilin", 4, 3, { plateau: 0.15 }],
	["blob", 4, 3, { profile: "cone" }],
	["blob", 4, 3, { profile: "gauss" }],
	["strips", 4, 3, { K: 4 }],
]);
const images = await loadCorpus(["kodim23", "kodim04", "p-wide-1"]);
for (const [prim, W, H, o] of specs) {
	const m = make(prim, W, H, { ...o, solve: true });
	const payloads = [];
	const cols = [];
	for (const im of images) {
		const px = await loadPx(sharp, im.path, 48);
		const [c, r] = dims(px.portrait, W, H);
		const colours = solve(px, c * r + m.extra, m.model(c, r, px));
		cols.push({ colours, c, r, px });
		payloads.push(serializePayload(await m.encode(im.path, { sharp })));
	}
	const { renders, errors } = await renderInBrowser({ css: m.css, element: m.element }, images, payloads);
	const res = [];
	for (let i = 0; i < images.length; i++) {
		const im = images[i];
		const got = await sharp(renders[i]).removeAlpha().raw().toBuffer();
		const { colours, c, r, px } = cols[i];
		const want = predict(im.renderWidth, im.renderHeight, c * r + m.extra, m.model(c, r, px), colours);
		let sum = 0, max = 0;
		for (let k = 0; k < got.length; k++) { const d = Math.abs(got[k] - want[k]); sum += d; if (d > max) max = d; }
		res.push(`${im.name}: mean ${(sum / got.length).toFixed(2)} max ${max}`);
	}
	console.log(`${prim} ${W}x${H} ${JSON.stringify(o)} -> ${res.join(" | ")}${errors.length ? " ERR " + errors[0] : ""}`);
}
