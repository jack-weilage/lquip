// Probe 03: measure Chromium's "text cells + blur" transfer function against an analytic model
// (cell box convolved with a Gaussian, edge-renormalised), for two edge-handling variants:
//   key:      filter: blur(s) url(svg#alpha-key)   (blur then force alpha to 1 -> renormalised)
//   backdrop: ::after{backdrop-filter: blur(s)}    (Chromium's backdrop edge mode)
import { createRequire } from "node:module";
import { ALPHABET, buildFont } from "./font.mjs";
const require = createRequire(import.meta.url);
const { withPage, close } = require("./lib.cjs");
const sharp = (await import("sharp")).default;
const palette = ALPHABET.map((_, i) => { const v = Math.round((i / 89) * 255); return [v, v, v, 255]; });
const glyphs = [{ advance: 1000 }, { advance: 0, rects: [[0, -1000, 2000, 1000]] }];
ALPHABET.forEach((char, i) => glyphs.push({ char, advance: 1000, layers: [{ glyph: 1, colour: i }] }));
const url = `data:font/ttf;base64,${buildFont({ glyphs, palette }).toString("base64")}`;
export const KEY = `url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><filter id="a" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="255"/></feComponentTransfer></filter></svg>#a')`;
const W = 6, H = 4, PW = 384, PH = 256;
const S = Number(process.argv[2] ?? 0.5);
const css = `@font-face{font-family:lq;src:url(${url})}
.w{position:absolute;width:${PW}px;height:${PH}px;overflow:hidden;container-type:inline-size;background:#f0f}
.w::before{content:attr(l);position:absolute;inset:0;font:calc(100cqw/${W})/1 lq;line-break:anywhere;white-space:pre-wrap;width:${W}.5em}
.key::before{filter:blur(${S}em) ${KEY}}
.bd::after{content:"";position:absolute;inset:0;backdrop-filter:blur(calc(100cqw/${W}*${S}))}`;
const B = ALPHABET[0], Wh = ALPHABET[89];
const cellsAt = (list) => { let s = ""; for (let i = 0; i < W * H; i++) s += list.includes(i) ? Wh : B; return s; };
const cases = [cellsAt([8]), cellsAt([0]), cellsAt([6, 7, 8, 9, 10, 11])];
let html = `<style>html,body{margin:0}${css}</style>`;
cases.forEach((t, i) => { html += `<div class="w key" l="${t}" style="left:0;top:${i * 270}px"></div><div class="w bd" l="${t}" style="left:400px;top:${i * 270}px"></div>`; });
const png = await withPage(html, (page) => page.screenshot({ type: "png" }), { width: 800, height: 820 });
await sharp(png).toFile(new URL("./out-p03.png", import.meta.url).pathname);
const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const px = (x, y) => data[(y * info.width + x) * 3];
// analytic model: 1D weight of cell i at position x (in cells), gaussian sigma s (cells), renormalised over the grid
const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
const w1 = (i, x, s) => 0.5 * (erf((i + 1 - x) / (s * Math.SQRT2)) - erf((i - x) / (s * Math.SQRT2)));
const norm = (i, x, s, n) => { let t = 0; for (let k = 0; k < n; k++) t += w1(k, x, s); return w1(i, x, s) / t; };
const mirror = (i, x, s, n) => { let t = 0; for (let m = -2; m <= 2; m++) { t += w1(i + 2 * m * n, x, s) + w1(2 * m * n - 1 - i, x, s); } return t; };
const cell = PW / W;
for (const [name, ox] of [["key", 0], ["backdrop", 400]]) {
	for (const [label, ci, cy, row, edgeFn] of [["interior cell 8 (row profile)", 2, 1, 0], ["corner cell 0 (row profile)", 0, 0, 1]]) {
		let eN = 0, eM = 0, eP = 0;
		const samples = [];
		for (let x = 0; x < PW; x += 4) {
			const y = Math.round((cy + 0.5) * cell);
			const got = px(ox + x, row * 270 + y) / 255;
			const xc = (x + 0.5) / cell, yc = (y + 0.5) / cell;
			const mN = norm(ci, xc, S, W) * norm(cy, yc, S, H);
			const mM = mirror(ci, xc, S, W) * mirror(cy, yc, S, H);
			const mP = w1(ci, xc, S) * w1(cy, yc, S);
			eN = Math.max(eN, Math.abs(got - mN)); eM = Math.max(eM, Math.abs(got - mM)); eP = Math.max(eP, Math.abs(got - mP));
			if (x % 32 === 0) samples.push(got.toFixed(3));
		}
		console.log(`${name} | ${label} | max err vs renorm ${eN.toFixed(4)}  vs mirror ${eM.toFixed(4)}  vs plain ${eP.toFixed(4)} | ${samples.join(" ")}`);
	}
	// vertical profile through the white middle row band
	const col = [];
	for (let y = 0; y < PH; y += 16) col.push((px(ox + 190, 2 * 270 + y) / 255).toFixed(3));
	console.log(`${name} | row band column profile: ${col.join(" ")}`);
}
await close();
