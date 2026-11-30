// Turns a named chroma-lab config into a harness method (bench/methods/lab-chroma-<name>.mjs).
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";
export async function method(name) {
	const cfg = configs[name];
	if (!cfg) throw new Error(`unknown chroma config ${name}`);
	const codec = await build(cfg);
	const c = codec.cfg;
	return {
		id: `lab-chroma-${name}`,
		description: `tclow dct codec with chroma changes (weight ${c.chromaWeight}, pool ${c.chromaPool}, cfl ${JSON.stringify(c.cfl)}, encoder cl ${c.cl}), ${c.nodes.join("x")} cone blobs, one number < ${codec.total} in ${c.attr}="N"; fields ${codec.fields.map((f) => `${f.name}:${f.m}`).join(" ")}`,
		bits: Math.round(codec.bits * 10) / 10,
		element: "img",
		css: codec.css,
		encode: codec.encode,
	};
}
