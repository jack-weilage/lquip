// Carrier wildcard + sibling's encoder: shipped decoder pixels, payload in the fractional digits of the img's own
// height attribute (8 marginal bytes: "." + 7 digits), encoded with the priorart lab's analysis-by-synthesis search.
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { encode as absEncode } from "./lab-priorart-abs-rada20.mjs";

export const id = "lab-wildcards-hfrac-abs";
export const description = "shipped decoder; 20 bits in the fractional digits of height=\"H.ddddddd\" (attr(height type(*))), A-b-S encoder from lab-priorart-abs-rada20: 8 marginal bytes";
export const bits = 20;
export const marginalBytes = 8;
const base = await readFile(new URL("../../src/css/lqip-decoder.css", import.meta.url), "utf8");
export const css = `[height*="."]{--lqip:calc(round(mod(attr(height type(*)),1)*10000000) - 524288)}\n${base.replace('[style*="--lqip:"]', '[height*="."]')}`;
export async function encode(imagePath, ctx) {
	const meta = await sharp(imagePath).metadata();
	const { style } = await absEncode(imagePath, ctx);
	const n = Number(style.split(":")[1]) + 524288;
	return { attrs: { height: `${meta.height}.${String(n).padStart(7, "0")}` } };
}
