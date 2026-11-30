// Multi-number transform codec with a chroma-heavier allocation (see bench/lab/verify/chroma-high/).
import { method } from "../lab/verify/chroma-high/method.mjs";
export const { id, description, bits, element, css, encode } = await method("s103-n10x7", [4, 3], 16);
