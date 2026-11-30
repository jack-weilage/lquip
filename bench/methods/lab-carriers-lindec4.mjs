// 4-stop fitted linear gradient in ONE decimal number: l="N" (angle radix 12 + 4 × 12-bit sRGB), attr(l type(*)).
import { makeLinDec } from "../lab/carriers/lindec.mjs";
const m = makeLinDec(4);
export const id = "lab-carriers-lindec4";
export const description = "one decimal number in l=\"N\": 12 angles + 4×12-bit colours -> linear-gradient; @function decoder";
export const bits = m.bits;
export const css = m.css;
export const encode = m.encode;
