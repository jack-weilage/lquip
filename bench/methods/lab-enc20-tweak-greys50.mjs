// NOT drop-in: cell greys 25/50/60/75% (neutral representable)
import { makeMethod } from "../lab/enc20/method.mjs";
import { PROFILES, tweak, tweakCss } from "../lab/enc20/tweaks.mjs";

const decoder = tweak({ greys: [0.25, 0.5, 0.6, 0.75] });
export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-tweak-greys50",
	description: "decoder tweak (changes pixels): cell greys 25/50/60/75% (neutral representable); stage-1 optimal encoder",
	options: { refine: 0 },
	decoder,
	css: tweakCss(decoder),
});
