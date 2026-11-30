// Factory for the lab-enc20-* harness methods: the fast encoder + a decoder stylesheet + a carrier.
import { readFile } from "node:fs/promises";
import { createEncoder } from "./encoder.mjs";
import { createNormalEncoder } from "./tweaks.mjs";

export const shippedCss = await readFile(new URL("../../../src/css/lqip-decoder.css", import.meta.url), "utf8");

export function makeMethod({ id, description, options = {}, decoder, css = shippedCss, carrier = (value) => ({ style: `--lqip:${value}` }) }) {
	const encoder = decoder?.mode === "normal" ? createNormalEncoder(decoder, options) : createEncoder(options, decoder);
	return {
		id,
		description,
		bits: 20,
		element: "img",
		css,
		async encode(imagePath, { sharp }) {
			// The library's 64px analysis copy, exactly as src/index.ts makes it.
			const { data, info } = await sharp(imagePath, { autoOrient: true })
				.resize({ width: 64, height: 64, fit: "inside", withoutEnlargement: true })
				.ensureAlpha()
				.raw()
				.toBuffer({ resolveWithObject: true });
			return carrier(encoder.encode(data, info.width, info.height, info.channels));
		},
	};
}
