// Baseline payload + baseline pixels, alternative decoder stylesheet "fnSafe" (see bench/lab/newcss/decoders.mjs).
import { generateLQIP } from "../../src/index.ts";
import { fnSafe } from "../lab/newcss/decoders.mjs";
export const id = "lab-newcss-base-fnSafe";
export const description = "baseline 20-bit payload, decoder variant fnSafe";
export const bits = 20;
export const css = fnSafe;
export async function encode(imagePath) {
	return { style: `--lqip:${await generateLQIP(imagePath)}` };
}
