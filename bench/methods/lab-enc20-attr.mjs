// same integer, same pixels: recommended encoder + @function decoder reading l=\"N\" through attr(l type(*)), flat-colour fallback
import { makeMethod } from "../lab/enc20/method.mjs";
import { attrCarrier, fnAttrFlatC } from "../lab/enc20/decoders.mjs";

export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-attr",
	description: "same integer, same pixels: recommended encoder + @function decoder reading l=\"N\" through attr(l type(*)), flat-colour fallback",
	css: fnAttrFlatC,
	carrier: attrCarrier,
});
