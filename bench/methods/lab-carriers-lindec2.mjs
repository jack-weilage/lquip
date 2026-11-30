// 2-stop fitted linear gradient in ONE decimal number: l="N" (angle radix 12 + 2 × 12-bit sRGB), attr(l type(*)).
import { makeLinDec } from "../lab/carriers/lindec.mjs";
const m = makeLinDec(2);
export const id = "lab-carriers-lindec2";
export const description = "one decimal number in l=\"N\": 12 angles + 2×12-bit colours -> linear-gradient; @function decoder";
export const bits = m.bits;
export const css = m.css;
export const encode = m.encode;
