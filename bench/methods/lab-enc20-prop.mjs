// same integer, same pixels: recommended encoder + shipped decoder with its 7 colour properties registered via @property (2.2x cheaper recalc, no new syntax)
import { makeMethod } from "../lab/enc20/method.mjs";
import { shippedProp } from "../lab/enc20/decoders.mjs";

export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-prop",
	description: "same integer, same pixels: recommended encoder + shipped decoder with its 7 colour properties registered via @property (2.2x cheaper recalc, no new syntax)",
	css: shippedProp,
});
