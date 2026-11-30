// NOT drop-in: blob falloff: Gaussian profile, radius x1.25
import { makeMethod } from "../lab/enc20/method.mjs";
import { PROFILES, tweak, tweakCss } from "../lab/enc20/tweaks.mjs";

const decoder = tweak({ stops: PROFILES.gauss, radius: 1.25 });
export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-tweak-gauss125",
	description: "decoder tweak (changes pixels): blob falloff: Gaussian profile, radius x1.25; stage-1 optimal encoder",
	options: { refine: 0 },
	decoder,
	css: tweakCss(decoder),
});
