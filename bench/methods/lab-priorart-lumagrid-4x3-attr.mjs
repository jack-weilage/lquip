// Same scheme and bits as lab-priorart-lumagrid-4x3-48b, but the integer travels in a bare HTML
// attribute (<img a="120640876235398">) and enters CSS through attr(a type(*)) instead of an inline
// custom property. Saves 8 bytes per image. Chromium-only today (typed attr()).
import { makeLumaGrid } from "../lab/priorart/lumagrid.mjs";

const scheme = makeLumaGrid({ cols: 4, rows: 3, lumaBits: 3, chroma: 1, wordBits: 48, carrier: "attr" });
export const id = "lab-priorart-lumagrid-4x3-attr";
export const description = "luma grid 4x3 x 3 bit + 1 chroma pair, 48 bits in one bare attribute read with attr(a type(*))";
export const bits = scheme.bits;
export const css = scheme.css;
export const encode = scheme.encode;
