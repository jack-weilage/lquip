// NOT drop-in: normal blending, blob colour = base shifted in Oklab L by -.25/-.08/+.08/+.25
import { makeMethod } from "../lab/enc20/method.mjs";
import { PROFILES, tweak, tweakCss } from "../lab/enc20/tweaks.mjs";

const decoder = tweak({ mode: "normal", deltas: [-0.25, -0.08, 0.08, 0.25] });
export const { id, description, bits, element, css, encode } = makeMethod({
	id: "lab-enc20-tweak-normal",
	description: "decoder tweak (changes pixels): normal blending, blob colour = base shifted in Oklab L by -.25/-.08/+.08/+.25; stage-1 optimal encoder",
	options: { refine: 0 },
	decoder,
	css: tweakCss(decoder),
});
