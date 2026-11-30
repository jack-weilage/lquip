// same integer, same pixels: recommended encoder + @function decoder accepting both style=\"--lqip:N\" and l=\"N\" (measured with l=)
import { makeMethod } from "../lab/enc20/method.mjs";
import { attrCarrier, fnDualFlatC } from "../lab/enc20/decoders.mjs";

export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-dual",
	description: "same integer, same pixels: recommended encoder + @function decoder accepting both style=\"--lqip:N\" and l=\"N\" (measured with l=)",
	css: fnDualFlatC,
	carrier: attrCarrier,
});
