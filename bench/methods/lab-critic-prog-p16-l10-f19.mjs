// Scalable tclow DCT codec, rate-distortion parameter lambda = 0.10, never truncated below the 19-bit base tier
// (see bench/lab/critic/prog.mjs). Same stylesheet for every lambda.
import { progMethod } from "../lab/critic/prog.mjs";
const m = await progMethod("p16", 0.10, { floorBits: 19 });
export const { id, description, element, css, encode } = m;
