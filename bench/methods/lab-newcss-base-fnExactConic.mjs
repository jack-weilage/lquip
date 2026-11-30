// Baseline payload + baseline pixels, alternative decoder stylesheet "fnExactConic" (see bench/lab/newcss/decoders.mjs).
import { generateLQIP } from "../../src/index.ts";
import { fnExactConic } from "../lab/newcss/decoders.mjs";
export const id = "lab-newcss-base-fnExactConic";
export const description = "baseline 20-bit payload, decoder variant fnExactConic";
export const bits = 20;
export const css = fnExactConic;
export async function encode(imagePath) {
	return { style: `--lqip:${await generateLQIP(imagePath)}` };
}
