// Shipped 20-bit format and shipped decoder CSS, byte for byte; only the encoder differs.
import { makeMethod } from "../lab/enc20/method.mjs";

export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-l2",
	description: "shipped format + shipped decoder; fast ABS encoder, stage 1 + Oklab squared-error refinement of 8 bases",
	options: { refine: 8, castWeight: 0 },
});
