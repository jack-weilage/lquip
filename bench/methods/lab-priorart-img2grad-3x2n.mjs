// Prior art (inline-CSS family, no shared decoder): img2gradient-style blob grid, 3x2 cells
// (transposed for portrait), overlap 1.7, naive per-cell average colours (no compensation).
// One radial-gradient per cell over a background colour, all in the style attribute.
import { blobGridStyle } from "../lab/priorart/blobgrid.mjs";
import { loadTarget } from "../lab/priorart/lib.mjs";

export const id = "lab-priorart-img2grad-3x2n";
export const description = "img2gradient-style inline blob grid 3x2, naive colours (no shared decoder)";
export const bits = null;
export const css = "";

export async function encode(imagePath, { sharp }) {
	const target = await loadTarget(imagePath, sharp, 32);
	const [cols, rows] = target.width >= target.height ? [3, 2] : [2, 3];
	return { style: blobGridStyle(target, cols, rows, 1.7, { compensate: false }).style };
}
