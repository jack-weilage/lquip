// Render lab: exact signed cosine synthesis on a bare <img> via background-blend-mode: difference
// (diagonal ridge gradients; see bench/lab/render/dct.mjs). Real-valued coefficients sent as raw colours.
import { makeDct } from "../lab/render/dct.mjs";
const m = makeDct(4, 3, "rect");
export const id = "lab-render-dctdiff-4x3";
export const description = "render lab: DCT-like cosine synthesis (4x3 rect set, " + m.layers + " ridge layers) with difference blending on a bare img; raw coefficients";
export const element = "img";
export const css = m.css;
export const landscapeCss = m.landscapeCss;
export async function encode(p, ctx) { const e = await m.encode(p, ctx); return { style: e.style }; }
