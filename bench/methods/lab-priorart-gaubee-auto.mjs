// Prior art: Gaubee/lqip-blurhash (2026-08), all four modes; the encoder keeps the best of
// {single, dual} x {native, 90deg-rotated cell grid}. Decoder CSS verbatim (selector changed);
// encoder re-implemented (analysis by synthesis, see bench/lab/priorart/gaubee.mjs).
import { css as decoder, makeEncoder } from "../lab/priorart/gaubee-method.mjs";

export const id = "lab-priorart-gaubee-auto";
export const description = "Gaubee lqip-blurhash, best of 4 modes (single/dual x native/rotated grid), re-implemented A-b-S encoder";
export const bits = 32;
export const css = decoder;
export const encode = makeEncoder("auto");
