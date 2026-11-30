// Baseline payload + baseline pixels, alternative decoder stylesheet "fnPortable" (see bench/lab/newcss/decoders.mjs).
import { generateLQIP } from "../../src/index.ts";
import { fnPortable } from "../lab/newcss/decoders.mjs";
export const id = "lab-newcss-base-fnPortable";
export const description = "baseline 20-bit payload, decoder variant fnPortable";
export const bits = 20;
export const css = fnPortable;
export async function encode(imagePath) {
	return { style: `--lqip:${await generateLQIP(imagePath)}` };
}
