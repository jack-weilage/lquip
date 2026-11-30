// Prototype from the prior-art synthesis (see bench/lab/priorart/lumagrid.mjs): 12x8 lightness cells
// (2 bit each) + 2x2 bilinear chroma (4+4 bit per corner), drawn as plain two-stop radial blobs with
// normal blending; colours solved against the composite. Payload = plain integers of <= 46 bits.
import { makeLumaGrid } from "../lab/priorart/lumagrid.mjs";

const scheme = makeLumaGrid({ cols: 12, rows: 8, lumaBits: 2, chroma: 2, wordBits: 46 });
export const id = "lab-priorart-lumagrid-12x8-227b";
export const description = "luma grid 12x8 x 2 bit + chroma 2x2, plain radial blobs, " + scheme.bits + " bits in " + scheme.words + " integer(s)";
export const bits = scheme.bits;
export const css = scheme.css;
export const encode = scheme.encode;
