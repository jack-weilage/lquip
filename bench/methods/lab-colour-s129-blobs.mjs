// Colour-first allocation of the transform codec (see bench/lab/verify/chroma-high/).
import { custom } from "../lab/verify/chroma-high/method.mjs";
export const { id, description, bits, element, css, encode } = await custom("lab-colour-s129-blobs", "s129-n9x6", { renderer: "blobs", nodes: [8, 6], chromaPool: [4, 3], chromaWeight: 24, Ry: 2 });
