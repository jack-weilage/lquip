// Baseline payload + baseline pixels, alternative decoder stylesheet "fnExactPow" (see bench/lab/newcss/decoders.mjs).
import { generateLQIP } from "../../src/index.ts";
import { fnExactPow } from "../lab/newcss/decoders.mjs";
export const id = "lab-newcss-base-fnExactPow";
export const description = "baseline 20-bit payload, decoder variant fnExactPow";
export const bits = 20;
export const css = fnExactPow;
export async function encode(imagePath) {
	return { style: `--lqip:${await generateLQIP(imagePath)}` };
}
