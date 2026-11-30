// Baseline pixels, pixel-identical @function decoder, payload in a bare attribute read with attr(q number).
import { generateLQIP } from "../../src/index.ts";
import { fnExactAttr } from "../lab/newcss/decoders.mjs";
export const id = "lab-newcss-base-fnExactAttr";
export const description = "baseline 20-bit payload in q=\"N\" via attr(q number), pixel-identical @function decoder";
export const bits = 20;
export const css = fnExactAttr;
export async function encode(imagePath) {
	return { attrs: { q: String((await generateLQIP(imagePath)) + 2 ** 19) } };
}
