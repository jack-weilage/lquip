// Render lab: exact signed cosine synthesis on a bare <img> via background-blend-mode: difference
// (diagonal ridge gradients; see bench/lab/render/dct.mjs). Real-valued coefficients sent as raw colours.
import { makeDct } from "../lab/render/dct.mjs";
const m = makeDct(6, 4, "tri");
export const id = "lab-render-dctdiff-tri6x4";
export const description = "render lab: DCT-like cosine synthesis (6x4 tri set, " + m.layers + " ridge layers) with difference blending on a bare img; raw coefficients";
export const element = "img";
export const css = m.css;
export const landscapeCss = m.landscapeCss;
export async function encode(p, ctx) { const e = await m.encode(p, ctx); return { style: e.style }; }
