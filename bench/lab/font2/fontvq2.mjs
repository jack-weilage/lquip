// font2: font-as-decoder v2. Same carrier as bench/lab/wildcards/fontvq.mjs (1 printable ASCII char = one bw x bh
// patch of colour cells drawn by a constant COLRv0 font), with:
//  - "L2" layout: the text is laid out at a fixed integer font size (cell = CELL px, so every advance and line box is
//    an integer) and the whole pseudo-element is scaled to the wrapper with scale:tan(atan2(100cqw, <px>)) (a
//    length ratio that also parses outside Chromium; calc(100cqw / <px>) gives identical pixels). Immune to
//    minimum-font-size settings and to fractional advances.
//  - a shared-palette WOFF2 font (Node's built-in brotli; glyf/loca untransformed), one font for every tier.
//  - hardened pseudo-element (all:initial, empty alt text, ltr), wrapper rules for <picture>/<div>.
// make({ bw, bh, N, sigma, book, palette, ... }) -> { css, encode, encodeTarget, element, bits }
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basisMirror, blockGrid, blockVectors, blockVectorsLS, icmSym, loadTarget, nearestEntry, toFloat } from "./codec.mjs";
import { ALPHABET, b64, fontForBook, toWoff2 } from "./lib.mjs";

export const KEY = `url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><filter id="a" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="255"/></feComponentTransfer></filter></svg>#a')`;
/** Attribute name <-> characters per row: a=1 ... z=26. */
export const NAMES = "abcdefghijklmnopqrstuvwxyz";
export const CELL = 16;

/**
 * Decoder stylesheet. fonts: [{ family, bw, bh, url, names }] (names: string of attribute letters, index+1 = chars per row).
 * sigma in cells. edge: "key" (blur + constant SVG alpha-key) or "mirror" (::after backdrop-filter, no SVG).
 */
export function decoderCss({ url, bw, bh, sigma, names = NAMES, edge = "key", family = "q", cell = CELL, tag = "div" }) {
	// Scoped to one wrapper tag: bare [d], [x], [y], [r] would also match inline SVG attributes.
	const S = `${tag}:is(${[...names].map((n) => `[${n}]`).join(",")})`;
	const fs = bh * cell, adv = bw * cell;
	const blur = +(sigma * cell).toFixed(3);
	let css = `@font-face{font-family:${family};src:url(${url})}\n`;
	css += `${S}{display:block;position:relative;container-type:inline-size;overflow:hidden;isolation:isolate;writing-mode:horizontal-tb}\n`;
	css += `${S}::before{all:initial;position:absolute;left:0;top:0;z-index:-1;forced-color-adjust:none;width:calc((var(--w) + .5)*${adv}px);font:${fs}px/1 ${family};white-space:pre-wrap;line-break:anywhere;direction:ltr;transform-origin:0 0;scale:tan(atan2(100cqw,var(--w)*${adv}px))`;
	css += edge === "key" ? `;filter:blur(${blur}px) ${KEY}}\n` : `}\n${S}::after{content:"";position:absolute;inset:0;z-index:-1;backdrop-filter:blur(calc(100cqw/var(--w)*${+(sigma / bw).toFixed(4)}))}\n`;
	css += [...names].map((n, i) => `${tag}[${n}]{--w:${i + 1}}${tag}[${n}]::before{content:attr(${n})/""}`).join("\n");
	return css;
}

const CACHE = new URL("./cache/enc/", import.meta.url);
export function make({ id, bw, bh, N, sigma = 0.5, book8, palette, chars = ALPHABET, edge = "key", init = "means", sweeps = 8, cell = CELL, names = NAMES, long = 32, tag = "div" }) {
	// book8: [K][cells][3] 8-bit colours (already palette-quantised if `palette` is given)
	const book = toFloat(book8);
	const pidx = palette ? new Map(palette.map((c, i) => [c.join(","), i])) : null;
	const ttf = fontForBook(palette ? book8.map((e) => e.map((c) => pidx.get(c.join(",")))) : book8, bw, bh, { palette, chars });
	const woff2 = toWoff2(ttf);
	const css = decoderCss({ url: `data:font/woff2;base64,${b64(woff2)}`, bw, bh, sigma, edge, cell, names, tag });
	const sig = createHash("sha1").update(JSON.stringify({ bw, bh, N, sigma, book8, edge: edge === "mirror" ? "mirror2" : edge, init, sweeps, chars: chars.join(""), ...(long !== 32 ? { long } : {}) })).digest("hex").slice(0, 12);
	function encodeTarget(t) {
		const g = blockGrid(t, N, bw, bh, sigma, "renorm");
		if (edge === "mirror") { g.bx = basisMirror(g.W, g.W, t.w, sigma); g.by = basisMirror(g.H, g.rowsExact, t.h, sigma); }
		const start = (init === "ls" ? blockVectorsLS(g, t) : blockVectors(g, t)).map((v) => nearestEntry(book, v));
		const r = icmSym(g, t, book, start, { sweeps });
		return { g, ...r };
	}
	async function encode(imagePath) {
		const key = createHash("sha1").update(imagePath).digest("hex").slice(0, 10);
		const dir = new URL(`./${sig}/`, CACHE);
		const file = new URL(`./${key}.json`, dir);
		if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
		const t = await loadTarget(imagePath, long);
		const { g, idx } = encodeTarget(t);
		if (g.Ws > names.length) throw new Error(`row of ${g.Ws} chars has no attribute name`);
		const out = { attrs: { [names[g.Ws - 1]]: idx.map((k) => chars[k]).join("") } };
		mkdirSync(dir, { recursive: true });
		writeFileSync(file, JSON.stringify(out));
		return out;
	}
	return { css, encode, encodeTarget, element: "div", bits: Math.round(N * Math.log2(book.length)), ttf, woff2 };
}
