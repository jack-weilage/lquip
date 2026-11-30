// Prototype from the prior-art synthesis (see bench/lab/priorart/lumagrid.mjs): 4x3 lightness cells
// (3 bit each) + one chroma pair (4+4 bit per corner), drawn as plain two-stop radial blobs with
// normal blending; colours solved against the composite. Payload = plain integers of <= 48 bits.
import { makeLumaGrid } from "../lab/priorart/lumagrid.mjs";

const scheme = makeLumaGrid({ cols: 4, rows: 3, lumaBits: 3, chroma: 1, wordBits: 48 });
export const id = "lab-priorart-lumagrid-4x3-48b";
export const description = "luma grid 4x3 x 3 bit + chroma 1x1, plain radial blobs, " + scheme.bits + " bits in " + scheme.words + " integer(s)";
export const bits = scheme.bits;
export const css = scheme.css;
export const encode = scheme.encode;
