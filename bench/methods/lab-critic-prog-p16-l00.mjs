// Scalable tclow DCT codec, rate-distortion parameter lambda = 0.00 (see bench/lab/critic/prog.mjs). Same stylesheet for every lambda.
import { progMethod } from "../lab/critic/prog.mjs";
const m = await progMethod("p16", 0.00);
export const { id, description, element, css, encode } = m;
