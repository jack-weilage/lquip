// Is the cached training matrix (tclow/cache/train-dct-flip.f64, git-ignored) what the code computes from
// bench/lab/codec/train (958 images, also git-ignored)? The stylesheets of tclow and prog are generated from it at import.
import { readFileSync } from "node:fs";
import { loadTrain } from "../../codec/lib.mjs";
import * as tl from "../../tclow/lib.mjs";
import { dctCoefs } from "../../codec/train.mjs";
const lib = { ...tl, dctCoefs };
const cached = new Float64Array(readFileSync(new URL("../../tclow/cache/train-dct-flip.f64", import.meta.url)).buffer.slice(0));
if (typeof lib.dctCoefs !== "function") { console.log("dctCoefs is not exported; cannot recompute without editing lab code. cached rows:", cached.length / (3 * lib.D)); process.exit(0); }
const train = await loadTrain("train", { flip: true });
const flat = new Float64Array(train.length * 3 * lib.D);
train.forEach((img, i) => flat.set(lib.dctCoefs(img.lab64, img.w64, img.h64, img.portrait), i * 3 * lib.D));
let max = 0;
for (let i = 0; i < Math.min(flat.length, cached.length); i++) max = Math.max(max, Math.abs(flat[i] - cached[i]));
console.log(`train images x flips: ${train.length}; recomputed length ${flat.length}, cached length ${cached.length}; max abs difference ${max}`);
