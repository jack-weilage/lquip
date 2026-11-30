// Colour-first allocation of the transform codec (see bench/lab/verify/chroma-high/).
import { customLow } from "../lab/verify/chroma-high/method.mjs";
export const { id, description, bits, element, css, encode } = await customLow("lab-colour-d16-w24", "dct-d16", { chromaPool: 3, chromaWeight: 24 });
