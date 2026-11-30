// NOT drop-in: a/b step .045 + base L .25-.85 + blob radius x1.25
import { makeMethod } from "../lab/enc20/method.mjs";
import { PROFILES, tweak, tweakCss } from "../lab/enc20/tweaks.mjs";

const decoder = tweak({ abStep: 0.045, L: [0.25, 0.85], radius: 1.25 });
export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-tweak-combo",
	description: "decoder tweak (changes pixels): a/b step .045 + base L .25-.85 + blob radius x1.25; stage-1 optimal encoder",
	options: { refine: 0 },
	decoder,
	css: tweakCss(decoder),
});
