// same integer, same pixels: recommended encoder + @function decoder (typed color() form) with a flat-colour @supports fallback
import { makeMethod } from "../lab/enc20/method.mjs";
import { fnFlatC } from "../lab/enc20/decoders.mjs";

export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-fn",
	description: "same integer, same pixels: recommended encoder + @function decoder (typed color() form) with a flat-colour @supports fallback",
	css: fnFlatC,
});
