// Harness methods for the transform codecs with a chroma-heavier ("colour-first") bit allocation.
import { configs as lowConfigs } from "../../tclow/configs.mjs";
import { build as buildLow } from "../../tclow/gen.mjs";
import { configs } from "../../tchigh/configs.mjs";
import { build } from "../../tchigh/gen.mjs";

/** Multi-number codec (bench/lab/tchigh) with a larger chroma pool and allocation weight. */
export async function method(base, pool, weight) {
	return custom(`lab-chromahi-${base}-p${pool.join("x")}-w${weight}`, base, { chromaPool: pool, chromaWeight: weight });
}
/** Multi-number codec with arbitrary overrides. */
export async function custom(id, base, over) {
	const codec = await build({ ...configs[base], ...over });
	const chroma = codec.comps.filter((c) => c.ch > 0).length;
	const c = codec.cfg;
	return {
		id,
		description: `tchigh ${base}, ${c.renderer} renderer, ${c.nodes.join("x")} nodes, chroma cosines up to ${c.chromaPool.join("x")} at allocation weight ${c.chromaWeight}: ${codec.comps.length} coefficients, ${chroma} of them chroma`,
		bits: Math.round(codec.bits * 10) / 10,
		element: "img",
		css: codec.css,
		encode: codec.encode,
	};
}
/** One-number codec (bench/lab/tclow) with overrides. */
export async function customLow(id, base, over) {
	const codec = await buildLow({ ...lowConfigs[base], ...over });
	return {
		id,
		description: `tclow ${base} with ${JSON.stringify(over)}: ${codec.layout ?? ""}`,
		bits: Math.round(codec.bits * 10) / 10,
		element: "img",
		css: codec.css,
		encode: codec.encode,
	};
}
