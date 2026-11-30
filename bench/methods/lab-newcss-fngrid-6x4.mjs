// New-CSS toolbox demo (bench/lab/newcss/fngrid.mjs): 6x4 10-bit Oklab cells packed 5 per attribute word, attr(x type(*)) carrier,
// one @function call per cell, cone blobs + base (LS-solved).
import { make } from "../lab/newcss/fngrid.mjs";
const m = make(6, 4, { auto: false });
export const id = "lab-newcss-fngrid-6x4";
export const description = "6x4 packed 10-bit Oklab cone blobs, attr words, 1 @function call/cell";
export const bits = 250;
export const css = m.css;
export const encode = m.encode;
