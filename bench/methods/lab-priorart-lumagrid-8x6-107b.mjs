// Prototype from the prior-art synthesis (see bench/lab/priorart/lumagrid.mjs): 8x6 lightness cells
// (2 bit each) + one chroma pair (4+4 bit per corner), drawn as plain two-stop radial blobs with
// normal blending; colours solved against the composite. Payload = plain integers of <= 37 bits.
import { makeLumaGrid } from "../lab/priorart/lumagrid.mjs";

const scheme = makeLumaGrid({ cols: 8, rows: 6, lumaBits: 2, chroma: 1, wordBits: 37 });
export const id = "lab-priorart-lumagrid-8x6-107b";
export const description = "luma grid 8x6 x 2 bit + chroma 1x1, plain radial blobs, " + scheme.bits + " bits in " + scheme.words + " integer(s)";
export const bits = scheme.bits;
export const css = scheme.css;
export const encode = scheme.encode;
