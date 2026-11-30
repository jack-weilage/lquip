// New-CSS toolbox demo (bench/lab/newcss/fngrid.mjs): 6x4 10-bit Oklab cells packed 5 per attribute word, attr(x type(*)) carrier,
// one @function call per cell, cone blobs + base (LS-solved), grid orientation switched for free from the img's width/height attributes via if(style(attr())).
import { make } from "../lab/newcss/fngrid.mjs";
const m = make(6, 4, { auto: true });
export const id = "lab-newcss-fngrid-6x4-auto";
export const description = "6x4 packed 10-bit Oklab cone blobs, attr words, 1 @function call/cell, orientation-adaptive via attr(width/height)";
export const bits = 250;
export const css = m.css;
export const encode = m.encode;
