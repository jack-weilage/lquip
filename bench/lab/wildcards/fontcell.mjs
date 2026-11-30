// "Font as decoder": the payload is a string of printable ASCII; a constant COLRv0 font (data: URL in the decoder
// stylesheet) maps each character to a solid cell in one of 90 palette colours; the wrapper's ::before lays the
// string out as a W-column grid of square cells and blurs it. No CSS arithmetic touches the payload at all.
//
// make({ N, sigma, paletteFile }) -> { css, encode, element, bits }
import { readFileSync } from "node:fs";
import { ALPHABET, buildFont } from "./font.mjs";
import { cellMeans, deltaE, gridFor, icm, loadTarget, nearest, oklab } from "./sandbox.mjs";

/** Alpha-key: after blur(), force alpha to 1 so edges are renormalised instead of fading to transparent. */
export const KEY = `url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><filter id="a" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="255"/></feComponentTransfer></filter></svg>#a')`;
/** Attribute name used for a grid that is W cells wide. */
const ATTR = { 2: "p", 3: "q", 4: "r", 5: "s", 6: "l", 7: "t", 8: "u", 9: "v", 10: "w", 11: "x", 12: "y", 13: "z", 14: "j", 15: "k", 16: "m", 17: "n", 18: "o" };
export const pickW = (target, N) => Math.max(2, Math.min(18, Math.round(Math.sqrt((N * target.renderW) / target.renderH))));

export function fontFor(palette, { bleed = 20 } = {}) {
	const glyphs = [{ advance: 1000 }, { advance: 0, rects: [[0, -bleed, 1000 + bleed, 1000]] }];
	ALPHABET.slice(0, palette.length).forEach((char, i) => glyphs.push({ char, advance: 1000, layers: [{ glyph: 1, colour: i }] }));
	return buildFont({ glyphs, palette: palette.map((c) => [...c, 255]) });
}

export function neighbourLists(pal, count) {
	const labs = pal.map((c) => { const o = new Float32Array(3); oklab(c[0], c[1], c[2], o, 0); return o; });
	return labs.map((a) => labs.map((b, k) => [(a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, k]).sort((x, y) => x[0] - y[0]).slice(0, count).map((e) => e[1]));
}

export function make({ N = 24, sigma = 0.5, paletteFile = "palette-90.json", widths = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18], prune = 0, edge = "key" } = {}) {
	const palette = JSON.parse(readFileSync(new URL(`./${paletteFile}`, import.meta.url), "utf8"));
	const pal = palette.map((c) => c.map((v) => v / 255));
	const font = fontFor(palette);
	const near = prune ? neighbourLists(pal, prune) : null;
	const sel = widths.map((w) => `[${ATTR[w]}]`).join(",");
	const blur = edge === "key" ? `filter:blur(${sigma}em) ${KEY}` : `filter:blur(${sigma}em)`;
	const css = `@font-face{font-family:q;src:url(data:font/ttf;base64,${font.toString("base64")})}
:is(${sel}){container-type:inline-size;overflow:hidden}
${widths.map((w) => `[${ATTR[w]}]::before{content:attr(${ATTR[w]});--w:${w}}`).join("\n")}
:is(${sel})::before{position:absolute;inset:0;width:calc(var(--w)*1em + .5em);font:calc(100cqw/var(--w))/1 q;white-space:pre-wrap;line-break:anywhere;${blur}}`;
	async function encodeTarget(t) {
		const W = pickW(t, N);
		const grid = gridFor(t, W, sigma);
		const init = cellMeans(grid, t).map((c) => nearest(pal, c));
		const { idx, render } = icm(grid, t, pal, init, near ? { candidates: (c, k) => near[k] } : {});
		return { W, H: grid.H, idx, modelDE: deltaE(render, t) };
	}
	async function encode(imagePath) {
		const t = await loadTarget(imagePath);
		const { W, idx } = await encodeTarget(t);
		return { attrs: { [ATTR[W]]: idx.map((k) => ALPHABET[k]).join("") } };
	}
	return { css, encode, encodeTarget, element: "div", bits: Math.round(N * Math.log2(palette.length)), fontBytes: font.length };
}
