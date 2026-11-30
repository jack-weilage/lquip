// Baseline payload + baseline pixels, alternative decoder stylesheet "minified" (see bench/lab/newcss/decoders.mjs).
import { generateLQIP } from "../../src/index.ts";
import { minified } from "../lab/newcss/decoders.mjs";
export const id = "lab-newcss-base-minified";
export const description = "baseline 20-bit payload, decoder variant minified";
export const bits = 20;
export const css = minified;
export async function encode(imagePath) {
	return { style: `--lqip:${await generateLQIP(imagePath)}` };
}
