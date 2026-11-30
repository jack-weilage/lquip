// Baseline payload + baseline pixels, alternative decoder stylesheet "fnExact" (see bench/lab/newcss/decoders.mjs).
import { generateLQIP } from "../../src/index.ts";
import { fnExact } from "../lab/newcss/decoders.mjs";
export const id = "lab-newcss-base-fnExact";
export const description = "baseline 20-bit payload, decoder variant fnExact";
export const bits = 20;
export const css = fnExact;
export async function encode(imagePath) {
	return { style: `--lqip:${await generateLQIP(imagePath)}` };
}
