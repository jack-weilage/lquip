// Zero-decode, two stop lists: l="<a1>,#rgb×3" (bottom) and m="<a2>,#rgb8×3" (top, alpha nibble 8 = 53%).
// Additive ridge model  pixel = .47·A(u) + .53·B(v); colours solved by least squares.
import { hex3, loadPixels } from "../lab/carriers/fit.mjs";
import { fitCross } from "../lab/carriers/models.mjs";

export const id = "lab-carriers-cross33";
export const description = "zero-decode: two crossed linear-gradient stop lists in attrs l and m (3+3 hex colours)";
export const bits = 80;
export const css = `[l]{background:linear-gradient(attr(m type(*))),linear-gradient(attr(l type(*)))}`;
const K1 = 3, K2 = 3;
export async function encode(imagePath, { sharp }) {
	const px = await loadPixels(sharp, imagePath);
	const b = fitCross(px, K1, K2);
	return { attrs: { l: `${b.a1}deg,${b.colours.slice(0, K1).map(hex3).join(",")}`, m: `${b.a2}deg,${b.colours.slice(K1).map((c) => hex3(c) + "8").join(",")}` } };
}
