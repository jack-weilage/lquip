import type { OklabColor } from "./color";

/**
 * The quantized base color: 2 bits of Oklab L, 3 bits each of a and b.
 */
export interface OklabBits {
	ll: number;
	aaa: number;
	bbb: number;
}

/**
 * Converts base color bits to the Oklab color the CSS decoder renders for them.
 *
 * This must stay in sync with `--lqip-base-clr` in `src/css/lqip-decoder.css`. Note that a and b
 * are not on the same scale: a spans -0.35 to 0.2625 and b spans -0.2625 to 0.35, so that neutral
 * (a = 0, b = 0) is exactly representable as aaa = 4, bbb = 3.
 */
export function bitsToOklab({ ll, aaa, bbb }: OklabBits): OklabColor {
	return {
		l: (ll / 3) * 0.6 + 0.2,
		a: (aaa / 8) * 0.7 - 0.35,
		b: ((bbb + 1) / 8) * 0.7 - 0.35,
	};
}

// Scales a or b away from the center, so that the comparison below is not biased towards neutral.
function scaleChroma(component: number, chroma: number): number {
	return component / (1e-6 + Math.sqrt(chroma));
}

/**
 * Finds the base color bits whose decoded color is closest to the target color.
 *
 * Searching every combination, rather than quantizing each channel independently, guarantees the
 * encoder agrees with the decoder's scale and picks the best match the 8 bits can express.
 */
export function findOklabBits(target: OklabColor): OklabBits {
	const targetChroma = Math.hypot(target.a, target.b);
	const targetA = scaleChroma(target.a, targetChroma);
	const targetB = scaleChroma(target.b, targetChroma);

	let best: OklabBits = { ll: 0, aaa: 0, bbb: 0 };
	let bestDifference = Number.POSITIVE_INFINITY;

	for (let ll = 0; ll <= 0b11; ll++) {
		for (let aaa = 0; aaa <= 0b111; aaa++) {
			for (let bbb = 0; bbb <= 0b111; bbb++) {
				const candidate = bitsToOklab({ ll, aaa, bbb });
				const chroma = Math.hypot(candidate.a, candidate.b);
				const difference = Math.hypot(
					candidate.l - target.l,
					scaleChroma(candidate.a, chroma) - targetA,
					scaleChroma(candidate.b, chroma) - targetB,
				);

				if (difference < bestDifference) {
					bestDifference = difference;
					best = { ll, aaa, bbb };
				}
			}
		}
	}

	return best;
}

/**
 * Quantizes the lightness of a grid cell to 2 bits, relative to the base color's lightness.
 *
 * The decoder blends each cell over the base color with `hard-light`, where mid grey leaves the
 * base unchanged, darker greys darken it and lighter greys lighten it. Cells therefore store how
 * much lighter or darker they are than the base, not their absolute lightness.
 *
 * @param lightness - Oklab L of the cell.
 * @param baseLightness - Oklab L of the decoded (quantized) base color.
 * @param coverage - How opaque the cell is, from 0 to 1. Transparent cells stay neutral.
 */
export function quantizeCell(lightness: number, baseLightness: number, coverage = 1): number {
	const value = 0.5 + (lightness - baseLightness) * coverage;

	return Math.round(Math.max(0, Math.min(1, value)) * 0b11);
}

/**
 * Packs six cell values and the base color bits into the 20-bit LQIP integer.
 *
 * Layout, from most to least significant bit: six 2-bit cells in reading order (left to right,
 * top to bottom), then 2 bits L, 3 bits a, 3 bits b. The result is offset by -2^19 to center it
 * on zero, keeping it within the integer range CSS handles reliably.
 */
export function packLQIP(cells: readonly number[], { ll, aaa, bbb }: OklabBits): number {
	let value = ((ll & 0b11) << 6) | ((aaa & 0b111) << 3) | (bbb & 0b111);

	for (let i = 0; i < 6; i++) {
		value |= ((cells[i] ?? 0) & 0b11) << (18 - i * 2);
	}

	return value - 2 ** 19;
}
