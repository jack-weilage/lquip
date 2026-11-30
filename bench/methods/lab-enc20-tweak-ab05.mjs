// NOT drop-in: a/b step 0.0875 -> 0.05 (a = (i-4)*.05, b = (i-3)*.05)
import { makeMethod } from "../lab/enc20/method.mjs";
import { PROFILES, tweak, tweakCss } from "../lab/enc20/tweaks.mjs";

const decoder = tweak({ abStep: 0.05 });
export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-tweak-ab05",
	description: "decoder tweak (changes pixels): a/b step 0.0875 -> 0.05 (a = (i-4)*.05, b = (i-3)*.05); stage-1 optimal encoder",
	options: { refine: 0 },
	decoder,
	css: tweakCss(decoder),
});
