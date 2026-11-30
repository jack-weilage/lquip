// Baseline payload + baseline pixels, alternative decoder stylesheet "fnPlain" (see bench/lab/newcss/decoders.mjs).
import { generateLQIP } from "../../src/index.ts";
import { fnPlain } from "../lab/newcss/decoders.mjs";
export const id = "lab-newcss-base-fnPlain";
export const description = "baseline 20-bit payload, decoder variant fnPlain";
export const bits = 20;
export const css = fnPlain;
export async function encode(imagePath) {
	return { style: `--lqip:${await generateLQIP(imagePath)}` };
}
