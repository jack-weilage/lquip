// Prototype from the prior-art synthesis (see bench/lab/priorart/lumagrid.mjs): 6x4 lightness cells
// (3 bit each) + 2x2 bilinear chroma (4+4 bit per corner), drawn as plain two-stop radial blobs with
// normal blending; colours solved against the composite. Payload = plain integers of <= 38 bits.
import { makeLumaGrid } from "../lab/priorart/lumagrid.mjs";

const scheme = makeLumaGrid({ cols: 6, rows: 4, lumaBits: 3, chroma: 2, wordBits: 38 });
export const id = "lab-priorart-lumagrid-6x4-108b";
export const description = "luma grid 6x4 x 3 bit + chroma 2x2, plain radial blobs, " + scheme.bits + " bits in " + scheme.words + " integer(s)";
export const bits = scheme.bits;
export const css = scheme.css;
export const encode = scheme.encode;
