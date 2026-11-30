// Prototype from the prior-art synthesis (see bench/lab/priorart/lumagrid.mjs): 5x4 lightness cells
// (2 bit each) + one chroma pair (4+4 bit per corner), drawn as plain two-stop radial blobs with
// normal blending; colours solved against the composite. Payload = plain integers of <= 53 bits.
import { makeLumaGrid } from "../lab/priorart/lumagrid.mjs";

const scheme = makeLumaGrid({ cols: 5, rows: 4, lumaBits: 2, chroma: 1, wordBits: 53 });
export const id = "lab-priorart-lumagrid-5x4-51b";
export const description = "luma grid 5x4 x 2 bit + chroma 1x1, plain radial blobs, " + scheme.bits + " bits in " + scheme.words + " integer(s)";
export const bits = scheme.bits;
export const css = scheme.css;
export const encode = scheme.encode;
