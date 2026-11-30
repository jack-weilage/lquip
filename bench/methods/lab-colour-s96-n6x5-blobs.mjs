// Colour-first allocation of the transform codec (see bench/lab/verify/chroma-high/).
import { custom } from "../lab/verify/chroma-high/method.mjs";
export const { id, description, bits, element, css, encode } = await custom("lab-colour-s96-n6x5-blobs", "s96-n8x6", { renderer: "blobs", nodes: [6, 5], chromaPool: [4, 3], chromaWeight: 24, Ry: 2 });
