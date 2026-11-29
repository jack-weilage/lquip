import type { SharpInput } from "sharp";
import sharp from "sharp";
import type { RgbColor } from "./color";
import { rgbToOklab } from "./color";
import { bitsToOklab, findOklabBits, packLQIP, quantizeCell } from "./encode";

/**
 * Options for generating a low-quality image placeholder (LQIP).
 */
export interface LQIPOptions {
	/**
	 * Whether to use fast mode, which derives the grid from a copy of the image downscaled to at
	 * most 64px on its longest side, rather than from the full-size image.
	 *
	 * @default true
	 */
	fast?: boolean;
}

/** Longest side of the downscaled copy of the image used for analysis. */
const ANALYSIS_SIZE = 64;

/**
 * Generates a 20-bit integer representing a low-quality image placeholder (LQIP) for the given image input.
 *
 * @param input - The image input (file path, buffer, etc.) compatible with Sharp.
 * @param options - Optional settings for LQIP generation.
 *
 * @returns A promise that resolves to a 20-bit integer representing the LQIP.
 */
export async function generateLQIP(input: SharpInput, options: LQIPOptions = {}): Promise<number> {
	const { fast = true } = options;

	// Apply EXIF orientation, so the grid matches the image as browsers display it.
	let image = sharp(input, { autoOrient: true });

	// Operations on a Sharp instance only run when it produces output, so the downscaled copy has
	// to be rendered to a buffer before it can be analyzed.
	const small = await image
		.clone()
		.resize({
			width: ANALYSIS_SIZE,
			height: ANALYSIS_SIZE,
			fit: "inside",
			withoutEnlargement: true,
		})
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });

	if (fast) {
		image = sharp(small.data, {
			raw: {
				width: small.info.width,
				height: small.info.height,
				channels: small.info.channels,
			},
		});
	}

	// Quantize the base color, then decode it again: the cells are stored relative to the base
	// color the decoder will actually render, not the one we asked for.
	const baseColor = dominantColor(small.data, small.info.channels);
	const baseBits = findOklabBits(rgbToOklab(baseColor));
	const baseLightness = bitsToOklab(baseBits).l;

	// Resize image to 3x2 to get the lightness of each cell
	const { data, info } = await image
		.resize({ width: 3, height: 2, fit: "fill" })
		.sharpen({ sigma: 1 })
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });

	const cells: number[] = [];

	for (let i = 0; i < 6; i++) {
		const index = i * info.channels;
		const pixel: RgbColor = {
			r: data[index] ?? 0,
			g: data[index + 1] ?? 0,
			b: data[index + 2] ?? 0,
		};
		const alpha = (data[index + 3] ?? 255) / 255;

		cells.push(quantizeCell(rgbToOklab(pixel).l, baseLightness, alpha));
	}

	return packLQIP(cells, baseBits);
}

/**
 * Finds the dominant color of raw RGBA pixel data: the average color of the most populated bin
 * of a 4096-bin RGB histogram.
 *
 * This is the same method as Sharp's `stats().dominant`, with two differences. Pixels are
 * weighted by their opacity, so the (typically black) color data behind transparent pixels is
 * not counted. And it returns the average of the colors in the winning bin rather than the
 * center of the bin, which is accurate enough to pick the right quantized base color.
 */
function dominantColor(data: Uint8Array, channels: number): RgbColor {
	// For each bin: total weight, then the weighted sum of each channel.
	const bins = new Float64Array(4096 * 4);
	let bestBin = -1;
	let bestWeight = 0;

	for (let index = 0; index < data.length; index += channels) {
		const r = data[index] ?? 0;
		const g = data[index + 1] ?? 0;
		const b = data[index + 2] ?? 0;
		const weight = (data[index + 3] ?? 255) / 255;

		const bin = (((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)) * 4;
		const total = (bins[bin] ?? 0) + weight;

		bins[bin] = total;
		bins[bin + 1] = (bins[bin + 1] ?? 0) + r * weight;
		bins[bin + 2] = (bins[bin + 2] ?? 0) + g * weight;
		bins[bin + 3] = (bins[bin + 3] ?? 0) + b * weight;

		if (total > bestWeight) {
			bestWeight = total;
			bestBin = bin;
		}
	}

	// Nothing is visible at all, any color will do.
	if (bestBin === -1) {
		return { r: 128, g: 128, b: 128 };
	}

	return {
		r: (bins[bestBin + 1] ?? 0) / bestWeight,
		g: (bins[bestBin + 2] ?? 0) / bestWeight,
		b: (bins[bestBin + 3] ?? 0) / bestWeight,
	};
}
