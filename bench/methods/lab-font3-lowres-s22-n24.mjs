// Low-res raster variant of lab-font3-s22-n24: same font and payloads, blur painted into a small layer that is stretched.
// See bench/lab/font3/lowres.mjs.
import { lowresMethod } from "../lab/font3/lowres.mjs";
import * as src from "./lab-font3-s22-n24.mjs";
const m = lowresMethod(src, { bw: 2, bh: 2, sigma: 1 });
export const id = "lab-font3-lowres-s22-n24";
export const description = "lab-font3-s22-n24 with the payload on an inner <i>: the blurred text is rastered at 8 px per cell and stretched by the compositor (will-change:transform + a scale that is applied 60 ms late)";
export const element = m.element;
export const bits = m.bits;
export const css = m.css;
export const encode = m.encode;
export const settleMs = m.settleMs;
