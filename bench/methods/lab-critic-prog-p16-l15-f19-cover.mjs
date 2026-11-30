// Scalable tclow DCT codec (lambda .15, 19-bit floor) with the object-fit:cover-aware decoder: identical pixels in the
// harness (no --box set); in a cropped box the site sets --box: <w/h> and the placeholder is cropped like the image
// (measured by bench/lab/critic/cover.mjs).
import { progMethod } from "../lab/critic/prog.mjs";
const m = await progMethod("p16", 0.15, { floorBits: 19, cover: true });
export const { id, description, element, css, encode } = m;
