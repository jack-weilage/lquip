// Colour-first allocation of the transform codec (see bench/lab/verify/chroma-high/).
import { custom } from "../lab/verify/chroma-high/method.mjs";
export const { id, description, bits, element, css, encode } = await custom("lab-colour-s149-blobs-w40", "s149-n10x7", { renderer: "blobs", chromaPool: [5, 4], chromaWeight: 40, Ry: 2 });
