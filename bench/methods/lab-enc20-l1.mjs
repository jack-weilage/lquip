// Shipped 20-bit format and shipped decoder CSS, byte for byte; only the encoder differs.
import { makeMethod } from "../lab/enc20/method.mjs";

export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-l1",
	description: "shipped format + shipped decoder; fast ABS encoder, stage 1 + mean Oklab distance refinement (the harness metric as objective; reference only)",
	options: { refine: 8, castWeight: 0, power: 1 },
});
