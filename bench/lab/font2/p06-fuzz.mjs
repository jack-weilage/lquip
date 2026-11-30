// Probe 06: fuzz the CSS decode against the JS model. Random payloads (uniform random characters = worst-case
// contrast), random row widths and aspect ratios, rendered in Chromium at 384px on the long side; the screenshot is
// box-averaged to 96px and compared with the analytic model (cells convolved with a Gaussian, edge-renormalised)
// evaluated at the same 96px grid. Reports mean and max abs channel difference (0..255).
// usage: node p06-fuzz.mjs '<json spec for methods.mjs>' [cases]
import { basis1d } from "../wildcards/sandbox.mjs";
import { basisMirror } from "./codec.mjs";
import { NAMES } from "./fontvq2.mjs";
import { bookFor, methodFor } from "./methods.mjs";
import { ALPHABET, closeBrowser, sharp, withPage } from "./lib.mjs";
const spec = JSON.parse(process.argv[2] ?? '{"shape":"3x2","N":24}');
const CASES = Number(process.argv[3] ?? 32);
const m = await methodFor(spec);
const b = await bookFor(spec);
const sigma = spec.renderSigma ?? spec.sigma ?? 0.5;
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const cases = [];
for (let c = 0; c < CASES; c++) {
	const aspect = [1.5, 0.6667, 1, 2.2, 1.37, 0.75][c % 6];
	const Ws = 1 + Math.floor(rnd() * (aspect < 1 ? 8 : 16));
	const rw = aspect >= 1 ? 384 : Math.round(384 * aspect), rh = aspect >= 1 ? Math.round(384 / aspect) : 384;
	const W = Ws * b.bw, rowsExact = W / (rw / rh), Hs = Math.ceil((rowsExact - 0.05) / b.bh);
	const idx = Array.from({ length: Ws * Hs }, () => Math.floor(rnd() * b.book.length));
	cases.push({ Ws, Hs, W, H: Hs * b.bh, rowsExact, rw, rh, idx, text: idx.map((k) => ALPHABET[k]).join("") });
}
const CELLW = 400;
const html = `<!doctype html><style>html,body{margin:0;background:#fff}${m.css}</style>${cases.map((c, i) => `<div ${NAMES[c.Ws - 1]}="${c.text}" style="position:absolute;left:${(i % 8) * CELLW}px;top:${Math.floor(i / 8) * CELLW}px;width:${c.rw}px;height:${c.rh}px"></div>`).join("")}`;
const png = await withPage(html, (page) => page.screenshot({ type: "png" }), { width: 8 * CELLW, height: Math.ceil(CASES / 8) * CELLW });
await closeBrowser();
const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
let worst = 0, total = 0, count = 0;
const per = [];
cases.forEach((c, i) => {
	const f = 4, w = Math.floor(c.rw / f), h = Math.floor(c.rh / f);
	const mk = (n, extent, len) => (spec.edge === "mirror" ? basisMirror(n, extent, len, sigma) : basis1d(n, extent, len, sigma, 4, "renorm"));
	const bx = mk(c.W, c.W * (w * f) / c.rw, w), by = mk(c.H, c.rowsExact * (h * f) / c.rh, h);
	let mx = 0, sum = 0;
	const ox = (i % 8) * CELLW, oy = Math.floor(i / 8) * CELLW;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const model = [0, 0, 0];
		for (let j = 0; j < c.H; j++) { const wy = by[j][y]; if (wy < 1e-5) continue; for (let ii = 0; ii < c.W; ii++) { const wgt = wy * bx[ii][x]; if (wgt < 1e-6) continue; const sym = c.idx[Math.floor(j / b.bh) * c.Ws + Math.floor(ii / b.bw)]; const col = b.palette[b.book[sym][(j % b.bh) * b.bw + (ii % b.bw)]]; model[0] += wgt * col[0]; model[1] += wgt * col[1]; model[2] += wgt * col[2]; } }
		for (let ch = 0; ch < 3; ch++) {
			let s = 0;
			for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) s += data[((oy + y * f + dy) * info.width + ox + x * f + dx) * 3 + ch];
			const d = Math.abs(s / (f * f) - model[ch]);
			if (d > mx) mx = d; sum += d; count++;
		}
	}
	total += sum; worst = Math.max(worst, mx);
	per.push(`${c.Ws}x${c.Hs}@${(c.rw / c.rh).toFixed(2)}:${mx.toFixed(1)}`);
});
console.log(`fuzz ${JSON.stringify(spec)}: ${CASES} random payloads, mean abs diff ${(total / count).toFixed(2)}, max ${worst.toFixed(1)} (of 255)\n  per case (chars WxH@aspect: max): ${per.join(" ")}`);
