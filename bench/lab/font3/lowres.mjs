// The blur font decoder, rastered small and stretched ("low-res" variant).
//
// The study's decoder puts text, scale and blur on one pseudo-element, so Chromium blurs at screen size: the blur
// radius is a fifth of the picture for the smallest tier and the filter is run again for every raster tile.
// Here the payload sits on an inner <i>:
//   wrapper  >  i (the layer: positioned, scaled to the wrapper, will-change:transform)  >  i::before (text + blur)
// The blur belongs to a descendant of the layer, so it is painted into the layer's own tiles. For its first
// `delay` ms the layer has scale 1 (a custom property held by a one-step animation), so those tiles are made at
// `cell` px per cell. When the scale then jumps to its real value, will-change:transform makes Chromium keep the
// tiles and stretch them. A blur stretched 3x to 20x is still the same blur.
// If the animation is disabled or the browser re-rasters anyway, the picture is the same and only the saving is lost.
import { KEY, NAMES } from "../font2/fontvq2.mjs";

export function lowresCss({ url, bw, bh, sigma, cell = 8, delay = 60, view = process.env.LQ_VIEW === "1", names = NAMES, tag = "div", family = "q" }) {
	const is = `:is(${[...names].map((n) => `[${n}]`).join(",")})`;
	const I = `${tag}>i${is}`;
	const fs = bh * cell, adv = bw * cell;
	let css = `@font-face{font-family:${family};src:url(${url})}\n`;
	css += `${tag}:has(>i${is}){display:block;position:relative;container-type:inline-size;overflow:hidden;isolation:isolate;writing-mode:horizontal-tb${view ? ";view-timeline:--lq" : ""}}\n`;
	css += `${I}{all:initial;position:absolute;left:0;top:0;z-index:-1;width:calc((var(--w) + .5)*${adv}px);transform-origin:0 0;will-change:transform;--lqs:tan(atan2(100cqw,var(--w)*${adv}px));scale:var(--lqs);${view ? `animation:lql steps(1,jump-end) both,lql ${delay}ms steps(1,jump-end);animation-timeline:--lq,auto;animation-range:entry 0% entry 15%,normal` : `animation:lql ${delay}ms steps(1,jump-end)`}}\n`;
	css += `@keyframes lql{from{--lqs:1;opacity:.004}}\n`;
	css += `${I}::before{all:initial;display:block;forced-color-adjust:none;font:${fs}px/1 ${family};white-space:pre-wrap;line-break:anywhere;direction:ltr;filter:blur(${+(sigma * cell).toFixed(3)}px) ${KEY}}\n`;
	css += [...names].map((n, i) => `${tag}>i[${n}]{--w:${i + 1}}${tag}>i[${n}]::before{content:attr(${n})/""}`).join("\n");
	return css;
}

/** Wraps a font2/font3 blur method (attribute on the wrapper) into the low-res form (attribute on an inner <i>). */
export function lowresMethod(m, { bw, bh, sigma, cell, delay } = {}) {
	const url = m.css.match(/@font-face\{[^}]*src:url\(([^)]*)\)/)[1];
	return {
		css: lowresCss({ url, bw, bh, sigma, cell, delay }),
		element: "div",
		bits: m.bits,
		settleMs: 400,
		encode: async (path, ctx) => {
			const { attrs } = await m.encode(path, ctx);
			const [name, text] = Object.entries(attrs)[0];
			return { attrs: {}, inner: `<i ${name}="${text}"></i>` };
		},
	};
}
