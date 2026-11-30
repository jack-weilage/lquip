// Prior art: Gaubee/lqip-blurhash (2026-08) "Dual-A9", mode 2 only.
// 32-bit #RRGGBBAA + --lqipm. Six frozen Rada hard-light cells (12 bit) + two L3 a3 b3 Oklab
// endpoints drawn as a top-to-bottom linear-gradient(in oklab) base. Decoder CSS verbatim (selector
// changed); encoder re-implemented (analysis by synthesis, see bench/lab/priorart/gaubee.mjs).
import { css as decoder, makeEncoder } from "../lab/priorart/gaubee-method.mjs";

export const id = "lab-priorart-gaubee-dual";
export const description = "Gaubee lqip-blurhash mode 2: 6 Rada cells + vertical 2-colour Oklab gradient base (2x9 bit), re-implemented A-b-S encoder";
export const bits = 32;
export const css = decoder;
export const encode = makeEncoder("dual");
