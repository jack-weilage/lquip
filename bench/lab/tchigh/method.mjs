// Turns a named config into a harness method.
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";

export async function method(name) {
	const cfg = configs[name];
	if (!cfg) throw new Error(`unknown tchigh config ${name}`);
	const codec = await build(cfg);
	const c = codec.cfg;
	const W = codec.wordInfo.length;
	return {
		id: `lab-tchigh-${name}`,
		description: `tchigh DCT transform codec, ${codec.comps.length} coefficients in ${W} numbers (${c.carrier === "fn" ? `${c.attr}="--${c.fn}(…)"` : `${c.attr}="A,B${W > 2 ? ",C" : ""}" ascending`}), ${c.nodes.join("x")} ${c.renderer === "cells" ? `hard cells + constant alpha-keyed SVG blur filter (data: URL), sigma ${c.sigma} cell` : "radial blobs"}, strip functions per ${c.order === "cols" ? "column" : "row"}`,
		bits: Math.round(codec.bits * 10) / 10,
		element: "img",
		css: codec.css,
		encode: codec.encode,
	};
}
