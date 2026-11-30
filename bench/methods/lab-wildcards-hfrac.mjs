// Carrier wildcard: the shipped 20 bits ride in the FRACTIONAL DIGITS of the img's own height attribute
// (height="512.0523841"), read back with attr(height type(*)). No new attribute at all: the marginal cost is
// "." + 7 digits = 8 bytes (the harness counts the whole height="..." attribute, see `marginalBytes`).
// Shipped decoder and shipped encoder, so pixels are identical to the baseline.
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { generateLQIP } from "../../src/index.ts";

export const id = "lab-wildcards-hfrac";
export const description = "shipped format + decoder, payload in the fractional digits of the height attribute (attr(height type(*))): 8 marginal bytes, no extra attribute";
export const bits = 20;
export const marginalBytes = 8;
const base = await readFile(new URL("../../src/css/lqip-decoder.css", import.meta.url), "utf8");
export const css = `[height*="."]{--lqip:calc(round(mod(attr(height type(*)),1)*10000000) - 524288)}\n${base.replace('[style*="--lqip:"]', '[height*="."]')}`;
export async function encode(imagePath) {
	const meta = await sharp(imagePath).metadata();
	const n = (await generateLQIP(imagePath)) + 524288;
	return { attrs: { height: `${meta.height}.${String(n).padStart(7, "0")}` } };
}
