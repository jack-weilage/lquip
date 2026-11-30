// Baseline payload + baseline pixels, alternative decoder stylesheet "fnGolf" (see bench/lab/newcss/decoders.mjs).
import { generateLQIP } from "../../src/index.ts";
import { fnGolf } from "../lab/newcss/decoders.mjs";
export const id = "lab-newcss-base-fnGolf";
export const description = "baseline 20-bit payload, decoder variant fnGolf";
export const bits = 20;
export const css = fnGolf;
export async function encode(imagePath) {
	return { style: `--lqip:${await generateLQIP(imagePath)}` };
}
