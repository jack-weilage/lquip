// Prior art: Gaubee/lqip-blurhash (2026-08) "Paper single", mode 0 only.
// 32-bit #RRGGBBAA + --lqipm. Six frozen Rada hard-light cells (12 bit) + one L6 a6 b6 Oklab base
// colour (18 bit). Decoder CSS verbatim (selector changed); encoder re-implemented (analysis by
// synthesis, see bench/lab/priorart/gaubee.mjs).
import { css as decoder, makeEncoder } from "../lab/priorart/gaubee-method.mjs";

export const id = "lab-priorart-gaubee-single";
export const description = "Gaubee lqip-blurhash mode 0: 6 Rada cells + 18-bit Oklab base in #RRGGBBAA (+ --lqipm), re-implemented A-b-S encoder";
export const bits = 32;
export const css = decoder;
export const encode = makeEncoder("single");
