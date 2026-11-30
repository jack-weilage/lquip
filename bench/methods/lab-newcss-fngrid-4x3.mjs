// New-CSS toolbox demo (bench/lab/newcss/fngrid.mjs): 4x3 10-bit Oklab cells packed 5 per attribute word, attr(x type(*)) carrier,
// one @function call per cell, cone blobs + base (LS-solved).
import { make } from "../lab/newcss/fngrid.mjs";
const m = make(4, 3, { auto: false });
export const id = "lab-newcss-fngrid-4x3";
export const description = "4x3 packed 10-bit Oklab cone blobs, attr words, 1 @function call/cell";
export const bits = 130;
export const css = m.css;
export const encode = m.encode;
