// Decoder stylesheet for the "nodes" font (bench/lab/font3/mkfont.py): text in a COLRv1 font, no filter.
// The wrapper's attribute name is the number of characters per row (a = 1 ... z = 26), its value the payload.
export const NAMES = "abcdefghijklmnopqrstuvwxyz";
export const CELL = 16;
export function nodesCss({ url, bw, bh, e = 0.35, names = NAMES, cell = CELL, tag = "div", family = "q" }) {
	const S = `${tag}:is(${[...names].map((n) => `[${n}]`).join(",")})`;
	const fs = bh * cell, adv = bw * cell;
	let css = `@font-face{font-family:${family};src:url(${url})}\n`;
	css += `${S}{display:block;position:relative;container-type:inline-size;overflow:hidden;isolation:isolate;writing-mode:horizontal-tb}\n`;
	// nodes sit on the left/top edge; the box is max(1, W - 1 + e) node pitches wide
	css += `${S}::before{all:initial;position:absolute;left:0;top:0;z-index:-1;forced-color-adjust:none;width:calc((var(--w) + .5)*${adv}px);font:${fs}px/1 ${family};white-space:pre-wrap;line-break:anywhere;direction:ltr;transform-origin:0 0;scale:tan(atan2(100cqw,max(1,var(--w)*${bw} - ${+(1 - e).toFixed(4)})*${cell}px))}\n`;
	css += [...names].map((n, i) => `${tag}[${n}]{--w:${i + 1}}${tag}[${n}]::before{content:attr(${n})/""}`).join("\n");
	return css;
}
