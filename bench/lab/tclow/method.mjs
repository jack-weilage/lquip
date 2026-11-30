// Turns a named config into a harness method.
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";

export async function method(name) {
	const cfg = configs[name];
	if (!cfg) throw new Error(`unknown tclow config ${name}`);
	const codec = await build(cfg);
	const c = codec.cfg;
	return {
		id: `lab-tclow-${name}`,
		description: `tclow ${c.basis} transform codec, ${c.renderer === "cross" ? `crossed gradients ${c.nodes.join("+")} stops (${c.crossBlend})` : `${c.nodes.join("x")} cone blobs`}, one number < ${codec.total} in ${c.carrier === "style" ? `style="--${c.attr}:N"` : `${c.attr}="N"`}, ${c.dequant} dequant; fields ${codec.fields.map((f) => `${f.name}:${f.m}`).join(" ")}`,
		bits: Math.round(codec.bits * 10) / 10,
		element: "img",
		css: codec.css,
		encode: codec.encode,
	};
}
