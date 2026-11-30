// Scalable tclow DCT codec, chroma-heavier allocation (finer a/b DC, three more chroma cosines, four fewer luma cosines);
// lambda = 0.15 (see bench/lab/critic/prog.mjs).
import { progMethod } from "../lab/critic/prog.mjs";
const m = await progMethod("p16v", 0.15, { floorBits: 19 });
export const { id, description, element, css, encode } = m;
