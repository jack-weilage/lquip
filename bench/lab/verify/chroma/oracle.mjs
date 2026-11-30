// Oracle study: how much chroma error can each chroma MODEL remove, unquantised, given the luma a tclow codec decodes?
//   bun oracle.mjs [dct-d10]
// For every corpus image: L = the codec's decoded L; chroma (a,b) = model fitted by least squares to the 32 px source,
// then everything goes through oklab->sRGB (clipped) and is scored like the harness (dE at 32) plus colour metrics at 16.
import { configs } from "../../tclow/configs.mjs";
import { build } from "../../tclow/gen.mjs";
import { lsq, oklabToSrgb, rgbToLabPlanar } from "../../tclow/lib.mjs";
import { agg, loadSet, scoreModel } from "./common.mjs";

const name = process.argv[2] ?? "dct-d10";
const images = await loadSet("corpus");
const codec = await build(configs[name]);
const cos = (u, n) => Float64Array.from({ length: n }, (_, i) => (u ? Math.SQRT2 * Math.cos((Math.PI * u * (i + 0.5)) / n) : 1));
const cosImg = (u, v, w, h) => { const cx = cos(u, w), cy = cos(v, h); const o = new Float64Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = cx[x] * cy[y]; return o; };
const bilinear = (src, sw, sh, w, h) => { // resample a planar field (model outputs are smooth)
	const o = new Float64Array(w * h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) / w) * sw - 0.5)), fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) / h) * sh - 0.5));
		const x0 = Math.min(sw - 2, Math.floor(fx)), y0 = Math.min(sh - 2, Math.floor(fy)), tx = fx - x0, ty = fy - y0;
		o[y * w + x] = (src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x0 + 1] * tx) * (1 - ty) + (src[(y0 + 1) * sw + x0] * (1 - tx) + src[(y0 + 1) * sw + x0 + 1] * tx) * ty;
	}
	return o;
};
const list = (nu, nv) => { const o = []; for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) if (u || v) o.push([u, v]); return o; };

// chroma models: (img, Ldec32 planar, a32, b32) -> { a, b } planar at 32 px
const fit = (G, t) => { const x = lsq(G, t, 1e-9); const o = new Float64Array(t.length); G.forEach((g, i) => { for (let p = 0; p < o.length; p++) o[p] += x[i] * g[p]; }); return o; };
const ones = (P) => new Float64Array(P).fill(1);
const models = {
	"flat (LS mean)": (im, L, a, b, P) => ({ a: fit([ones(P)], a), b: fit([ones(P)], b) }),
	"flat + b01": (im, L, a, b, P) => ({ a: fit([ones(P)], a), b: fit([ones(P), cosImg(0, 1, im.w32, im.h32)], b) }),
	"cos {01,10} a+b (4)": (im, L, a, b, P) => { const G = [ones(P), cosImg(0, 1, im.w32, im.h32), cosImg(1, 0, im.w32, im.h32)]; return { a: fit(G, a), b: fit(G, b) }; },
	"cos 2x2 a+b (6)": (im, L, a, b, P) => { const G = [ones(P), ...list(2, 2).map(([u, v]) => cosImg(u, v, im.w32, im.h32))]; return { a: fit(G, a), b: fit(G, b) }; },
	"cos 3x3 a+b (16)": (im, L, a, b, P) => { const G = [ones(P), ...list(3, 3).map(([u, v]) => cosImg(u, v, im.w32, im.h32))]; return { a: fit(G, a), b: fit(G, b) }; },
	"cos 4x3 a+b (22)": (im, L, a, b, P) => { const G = [ones(P), ...list(4, 3).map(([u, v]) => cosImg(u, v, im.w32, im.h32))]; return { a: fit(G, a), b: fit(G, b) }; },
	"CfL true L (2)": (im, L, a, b, P, Lt) => ({ a: fit([ones(P), Lt], a), b: fit([ones(P), Lt], b) }),
	"CfL decoded L (2)": (im, L, a, b, P) => ({ a: fit([ones(P), L], a), b: fit([ones(P), L], b) }),
	"CfL dec + b01 (3)": (im, L, a, b, P) => ({ a: fit([ones(P), L], a), b: fit([ones(P), L, cosImg(0, 1, im.w32, im.h32)], b) }),
	"CfL dec + {01,10} (6)": (im, L, a, b, P) => { const G = [ones(P), L, cosImg(0, 1, im.w32, im.h32), cosImg(1, 0, im.w32, im.h32)]; return { a: fit(G, a), b: fit(G, b) }; },
	"CfL dec + 2x2 (8)": (im, L, a, b, P) => { const G = [ones(P), L, ...list(2, 2).map(([u, v]) => cosImg(u, v, im.w32, im.h32))]; return { a: fit(G, a), b: fit(G, b) }; },
	"CfL dec + 3x3 (18)": (im, L, a, b, P) => { const G = [ones(P), L, ...list(3, 3).map(([u, v]) => cosImg(u, v, im.w32, im.h32))]; return { a: fit(G, a), b: fit(G, b) }; },
	// rank-1: one per-image chroma axis (principal axis of the residual) times a spatial field
	"axis x 2x2 (3+angle)": rank1(list(2, 2), false),
	"axis x 3x3 (8+angle)": rank1(list(3, 3), false),
	"CfL dec + axis x {01,10} (4+angle)": rank1([[0, 1], [1, 0]], true),
	"CfL dec + axis x 2x2 (5+angle)": rank1(list(2, 2), true),
	"CfL dec + axis x 3x3 (10+angle)": rank1(list(3, 3), true),
	"true chroma (bound)": (im, L, a, b) => ({ a, b }),
};
function rank1(uv, cfl) {
	return (im, L, a, b, P) => {
		const G0 = cfl ? [ones(P), L] : [ones(P)];
		const a0 = fit(G0, a), b0 = fit(G0, b);
		const G = uv.map(([u, v]) => cosImg(u, v, im.w32, im.h32));
		// project residual on the cosine span, take the principal axis of the projected coefficients
		const ra = Float64Array.from(a, (v, p) => v - a0[p]), rb = Float64Array.from(b, (v, p) => v - b0[p]);
		const ca = lsq(G, ra, 1e-9), cb = lsq(G, rb, 1e-9);
		let saa = 0, sbb = 0, sab = 0;
		for (let i = 0; i < G.length; i++) { saa += ca[i] * ca[i]; sbb += cb[i] * cb[i]; sab += ca[i] * cb[i]; }
		const th = 0.5 * Math.atan2(2 * sab, saa - sbb), ax = Math.cos(th), ay = Math.sin(th);
		const oa = Float64Array.from(a0), ob = Float64Array.from(b0);
		G.forEach((g, i) => { const k = ca[i] * ax + cb[i] * ay; for (let p = 0; p < P; p++) { oa[p] += k * ax * g[p]; ob[p] += k * ay * g[p]; } });
		return { a: oa, b: ob };
	};
}
console.log(`luma from ${name}; chroma model fitted by LS at 32 px (unquantised). chroma/cast/sat at 16 px as in critic/metrics.mjs`);
const mk = Object.keys(models);
const rowsBy = Object.fromEntries(mk.map((k) => [k, []]));
const rowsCodec = [];
for (const img of images) {
	const e = codec.encodeLab(img.lab32, img.w32, img.h32);
	rowsCodec.push(scoreModel(img, (w, h) => codec.render(e.payload, w, h)));
	const P = img.w32 * img.h32;
	const dec = rgbToLabPlanar(codec.render(e.payload, img.w32, img.h32));
	const L = dec.slice(0, P), a = img.lab32.slice(P, 2 * P), b = img.lab32.slice(2 * P), Lt = img.lab32.slice(0, P);
	for (const k of mk) {
		const c = models[k](img, L, a, b, P, Lt);
		const render = (w, h) => {
			const La = bilinear(L, img.w32, img.h32, w, h), aa = bilinear(c.a, img.w32, img.h32, w, h), bb = bilinear(c.b, img.w32, img.h32, w, h);
			const out = new Float64Array(3 * w * h);
			for (let p = 0; p < w * h; p++) oklabToSrgb(La[p], aa[p], bb[p], out, 3 * p);
			return out;
		};
		rowsBy[k].push(scoreModel(img, render));
	}
}
const line = (k, a) => console.log(`${k.padEnd(36)} dE ${a.dE.toFixed(2)}  chroma ${a.chroma.toFixed(2)}  cast ${a.cast.toFixed(2)}  sat ${a.sat.toFixed(2)}`);
line(`${name} as encoded`, agg(rowsCodec));
for (const k of mk) line(k, agg(rowsBy[k]));
// per-image view for the most colourful images
const colourful = [...rowsCodec].sort((x, y) => y.satSrc - x.satSrc).slice(0, 12).map((r) => r.name);
console.log("\nmost colourful (source chroma at 16 px): " + colourful.join(" "));
const sub = (rows) => agg(rows.filter((r) => colourful.includes(r.name)));
line(`[top12] ${name} as encoded`, sub(rowsCodec));
for (const k of mk) line(`[top12] ${k}`, sub(rowsBy[k]));
