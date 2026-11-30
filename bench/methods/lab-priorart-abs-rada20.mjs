// Control experiment: the shipped 20-bit format and the shipped decoder CSS, byte for byte, but with
// an analysis-by-synthesis encoder (the "future iteration" Lean Rada sketches in the article, and
// what mattdesl suggested on HN): try all 256 base colours, coordinate-descend the six cells against
// an offline model of the renderer, keep the payload with the lowest mean Oklab error.
// Zero extra bytes, zero decoder change; isolates how much the heuristic encoder leaves on the table.
import { readFile } from "node:fs/promises";
import { fitCells, loadTarget, oklabToSrgb, packRada, paperMasks, radaBaseLab } from "../lab/priorart/lib.mjs";

export const id = "lab-priorart-abs-rada20";
export const description = "shipped 20-bit format + shipped decoder, analysis-by-synthesis encoder (exhaustive base x cell descent)";
export const bits = 20;
export const css = await readFile(new URL("../../src/css/lqip-decoder.css", import.meta.url), "utf8");

export async function encode(imagePath, { sharp }) {
	const target = await loadTarget(imagePath, sharp, 24);
	const masks = paperMasks(target.width, target.height, false);
	let best = null;
	for (let ll = 0; ll < 4; ll++) {
		for (let aaa = 0; aaa < 8; aaa++) {
			for (let bbb = 0; bbb < 8; bbb++) {
				const fit = fitCells(target, masks, oklabToSrgb(...radaBaseLab(ll, aaa, bbb)));
				if (!best || fit.score < best.score) best = { ...fit, ll, aaa, bbb };
			}
		}
	}
	return { style: `--lqip:${packRada(best.cells, best.ll, best.aaa, best.bbb)}` };
}
