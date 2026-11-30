// Fast model-side evaluation (no browser): encodes the corpus with a config and scores the JS model's
// prediction with the harness-equivalent metrics of the codec lab.
//   bun bench/lab/tclow/eval.mjs <config> [key=value ...]     e.g. eval.mjs dct-d8 R=1.5 nodes=[6,4]
import { brotliCompressSync } from "node:zlib";
import { aggregate, fastScore, loadCorpus } from "../codec/lib.mjs";
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";
import { rgbToLabPlanar, toRgb8 } from "./lib.mjs";

export async function evaluate(cfg, { images, opts } = {}) {
	const codec = await build(cfg);
	images ??= await loadCorpus();
	const t0 = performance.now();
	let lin = 0;
	const rows = images.map((img) => {
		const e = codec.encodeLab(img.lab32, img.w32, img.h32, opts);
		lin += e.linearCost;
		return { ...fastScore(img, toRgb8(codec.render(e.payload, img.w32, img.h32)), toRgb8(codec.render(e.payload, img.w64, img.h64))), digits: String(e.payload).length, name: img.name, payload: e.payload };
	});
	const ms = (performance.now() - t0) / images.length;
	// smoothness of the model render at 128 px: 99th percentile of |Laplacian| of luma (the render lab's crease index)
	const crease = (r, img) => {
		const s = 128 / Math.max(img.width, img.height);
		const w = Math.round(img.width * s);
		const h = Math.round(img.height * s);
		const rgb = codec.render(r.payload, w, h);
		const lum = new Float64Array(w * h);
		for (let i = 0; i < w * h; i++) lum[i] = 255 * (0.299 * rgb[3 * i] + 0.587 * rgb[3 * i + 1] + 0.114 * rgb[3 * i + 2]);
		const lap = [];
		for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; lap.push(Math.abs(4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w])); }
		lap.sort((a, b) => a - b);
		return lap[Math.floor(lap.length * 0.99)];
	};
	const mean = (list) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
	// out-of-band artefacts: RMS of the rendered Oklab L in cosine frequencies the codec cannot carry (u >= 1.5 nx: scallops
	// along horizontal edges; v >= 1.5 ny: along vertical edges), x100. The render is aspect independent in box coordinates.
	const [nx, ny] = codec.cfg.nodes;
	const W = 96, H = 96;
	const cosT = (n, m) => Array.from({ length: n }, (_, u) => Float64Array.from({ length: m }, (_, i) => (u ? Math.SQRT2 : 1) * Math.cos((Math.PI * u * (i + 0.5)) / m)));
	const cx = cosT(W, W), cy = cosT(H, H);
	const oob = rows.map((r) => {
		const lab = rgbToLabPlanar(codec.render(r.payload, W, H));
		// separable DCT of the L plane
		const tmp = new Float64Array(W * H);
		for (let y = 0; y < H; y++) for (let u = 0; u < W; u++) { let s = 0; for (let x = 0; x < W; x++) s += lab[y * W + x] * cx[u][x]; tmp[y * W + u] = s / W; }
		let ex = 0, ey = 0;
		for (let u = 0; u < W; u++) for (let v = 0; v < H; v++) { let s = 0; for (let y = 0; y < H; y++) s += tmp[y * W + u] * cy[v][y]; s /= H; if (u >= 1.5 * nx) ex += s * s; else if (v >= 1.5 * ny) ey += s * s; }
		return [Math.sqrt(ex) * 100, Math.sqrt(ey) * 100];
	});
	const oobX = mean(oob.map((o) => o[0]));
	const oobY = mean(oob.map((o) => o[1]));
	const creaseL = mean(rows.filter((r, i) => !images[i].portrait).map((r) => crease(r, images[rows.indexOf(r)])));
	const creaseP = mean(rows.filter((r, i) => images[i].portrait).map((r) => crease(r, images[rows.indexOf(r)])));
	const dEP = mean(rows.filter((r, i) => images[i].portrait).map((r) => r.dE));
	return { codec, rows, creaseL, creaseP, dEP, oobX, oobY, ...aggregate(rows), digits: rows.reduce((a, r) => a + r.digits, 0) / rows.length, ms, linearCost: (lin / images.length) * 100 };
}
if (import.meta.main) {
	const names = process.argv.slice(2).filter((a) => !a.includes("="));
	const over = Object.fromEntries(process.argv.slice(2).filter((a) => a.includes("=")).map((a) => { const [k, v] = a.split("="); let val; try { val = JSON.parse(v); } catch { val = v; } return [k, val]; }));
	for (const name of names) {
		const r = await evaluate({ ...configs[name], ...over });
		const css = r.codec.css;
		console.log(`${name.padEnd(12)} dE ${r.dE.toFixed(3)} ssim ${r.ssim.toFixed(3)} psnr ${r.psnr.toFixed(2)} | ${r.codec.bits.toFixed(1)} bits, ${(r.digits + 4).toFixed(1)} B/img | css ${css.length}/${brotliCompressSync(Buffer.from(css)).length} | ${r.ms.toFixed(0)} ms/img | lin ${r.linearCost.toFixed(2)}\n   ${r.codec.layout}`);
	}
}
