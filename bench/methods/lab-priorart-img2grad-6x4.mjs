// Prior art (inline-CSS family, no shared decoder): img2gradient-style blob grid, 6x4 cells
// (transposed for portrait), overlap 1.7, colours solved so the alpha-over composite matches the photo (compensation solver).
// One radial-gradient per cell over a background colour, all in the style attribute.
import { blobGridStyle } from "../lab/priorart/blobgrid.mjs";
import { loadTarget } from "../lab/priorart/lib.mjs";

export const id = "lab-priorart-img2grad-6x4";
export const description = "img2gradient-style inline blob grid 6x4, compensated colours (no shared decoder)";
export const bits = null;
export const css = "";

export async function encode(imagePath, { sharp }) {
	const target = await loadTarget(imagePath, sharp, 32);
	const [cols, rows] = target.width >= target.height ? [6, 4] : [4, 6];
	return { style: blobGridStyle(target, cols, rows, 1.7, { compensate: true }).style };
}
