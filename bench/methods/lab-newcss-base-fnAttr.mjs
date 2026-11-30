// Baseline pixels, golfed @function decoder, payload in a bare attribute read with attr(q type(*)).
import { generateLQIP } from "../../src/index.ts";
import { fnAttr } from "../lab/newcss/decoders.mjs";
export const id = "lab-newcss-base-fnAttr";
export const description = "baseline 20-bit payload in q=\"N\" via attr(q type(*)), golfed @function decoder";
export const bits = 20;
export const css = fnAttr;
export async function encode(imagePath) {
	return { attrs: { q: String((await generateLQIP(imagePath)) + 2 ** 19) } };
}
