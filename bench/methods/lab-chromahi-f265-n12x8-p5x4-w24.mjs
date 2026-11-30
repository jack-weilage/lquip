// Multi-number transform codec with a chroma-heavier allocation (see bench/lab/verify/chroma-high/).
import { method } from "../lab/verify/chroma-high/method.mjs";
export const { id, description, bits, element, css, encode } = await method("f265-n12x8", [5, 4], 24);
