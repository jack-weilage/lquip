// Shipped 20-bit format and shipped decoder CSS, byte for byte; only the encoder differs.
import { makeMethod } from "../lab/enc20/method.mjs";

export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-s1",
	description: "shipped format + shipped decoder; fast ABS encoder, stage 1 only: exhaustive Y'CbCr least squares over all 2^20 payloads",
	options: { refine: 0 },
});
