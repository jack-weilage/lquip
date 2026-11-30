// Prior art: Lean Rada's own decoder as it is deployed on leanrada.com today (common.css fetched
// 2026-11-30). Same 20-bit payload as the article, but the renderer evolved: 12 layers instead of 6
// (six half-alpha blobs blended hard-light on top of six full-alpha blobs blended overlay) and the
// cell greys span 0..100% instead of 20..80%. Payload comes from lquip's unchanged encoder.
import { readFile } from "node:fs/promises";
import { generateLQIP } from "../../src/index.ts";

export const id = "lab-priorart-rada-site2026";
export const description = "Rada live-site decoder (12 layers: 6 hard-light@50% + 6 overlay, greys 0-100%), 20-bit payload";
export const bits = 20;
export const css = await readFile(new URL("../lab/priorart/css/rada-site-2026.css", import.meta.url), "utf8");

export async function encode(imagePath) {
	return { style: `--lqip:${await generateLQIP(imagePath)}` };
}
