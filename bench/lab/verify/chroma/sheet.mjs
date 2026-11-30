// Model-side contact sheet: source | variants... | oracle (the first variant's luma + unquantised 4x3-cosine chroma).
//   bun sheet.mjs out.png img1,img2 <tclow config> 'variant' 'variant' ... [--oracle]
import sharp from "sharp";
import { configs } from "../../tclow/configs.mjs";
import { lsq, oklabToSrgb, rgbToLabPlanar, toRgb8 } from "../../tclow/lib.mjs";
import { loadSet } from "./common.mjs";
import { parseVariant } from "./ev.mjs";
import { build } from "./gen.mjs";
const args = process.argv.slice(2).filter((a) => a !== "--oracle");
const [out, names, ...variants] = args;
const all = await loadSet("corpus");
const images = names.split(",").map((n) => all.find((i) => i.name === n));
const S = 224, G = 6;
const comps = [];
const png = (rgb8, w, h) => sharp(Buffer.from(rgb8), { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
const dims = (img) => { const s = S / Math.max(img.width, img.height); return [Math.round(img.width * s), Math.round(img.height * s)]; };
let y = 0;
for (const img of images) { const [w, h] = dims(img); comps.push({ input: await sharp(img.path).resize(w, h, { fit: "fill" }).png().toBuffer(), left: 0, top: y }); y += S + G; }
let x = S + G;
let first = null;
for (const variant of variants) {
	const [name, v] = variant.split(" ");
	const { over } = parseVariant(v);
	const codec = await build({ ...configs[name], ...over });
	y = 0;
	const pay = [];
	for (const img of images) {
		const [w, h] = dims(img);
		const e = codec.encodeLab(img.lab32, img.w32, img.h32);
		pay.push(e.payload);
		comps.push({ input: await png(toRgb8(codec.render(e.payload, w, h)), w, h), left: x, top: y });
		y += S + G;
	}
	first ??= { codec, pay };
	x += S + G;
}
if (process.argv.includes("--oracle")) {
	const cos = (u, n) => Float64Array.from({ length: n }, (_, i) => (u ? Math.SQRT2 * Math.cos((Math.PI * u * (i + 0.5)) / n) : 1));
	const uv = []; for (let v = 0; v < 3; v++) for (let u = 0; u < 4; u++) uv.push([u, v]);
	const basisAt = (w, h) => uv.map(([u, v]) => { const cx = cos(u, w), cy = cos(v, h); const o = new Float64Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) o[j * w + i] = cx[i] * cy[j]; return o; });
	y = 0;
	for (const [k, img] of images.entries()) {
		const [w, h] = dims(img);
		const P = img.w32 * img.h32;
		const G32 = basisAt(img.w32, img.h32), GW = basisAt(w, h);
		const ca = lsq(G32, img.lab32.slice(P, 2 * P), 1e-9), cb = lsq(G32, img.lab32.slice(2 * P), 1e-9);
		const lab = rgbToLabPlanar(first.codec.render(first.pay[k], w, h));
		const rgb = new Float64Array(3 * w * h);
		for (let p = 0; p < w * h; p++) { let a = 0, b = 0; for (let i = 0; i < uv.length; i++) { a += ca[i] * GW[i][p]; b += cb[i] * GW[i][p]; } oklabToSrgb(lab[p], a, b, rgb, 3 * p); }
		comps.push({ input: await png(toRgb8(rgb), w, h), left: x, top: y });
		y += S + G;
	}
	x += S + G;
}
await sharp({ create: { width: x, height: images.length * (S + G), channels: 3, background: "#fff" } }).composite(comps).png().toFile(out);
console.log(out);
