// The library as shipped: 20 bits in one integer, 3×2 hard-light radial blobs over an Oklab base.
import { readFile } from "node:fs/promises";
import { generateLQIP } from "../../src/index.ts";

export const id = "baseline";
export const description =
	"lquip 1.0: 20-bit integer, 3×2 greyscale hard-light blobs over an 8-bit Oklab base";
export const bits = 20;
export const css = await readFile(
	new URL("../../src/css/lqip-decoder.css", import.meta.url),
	"utf8",
);

export async function encode(imagePath) {
	return { style: `--lqip:${await generateLQIP(imagePath)}` };
}
