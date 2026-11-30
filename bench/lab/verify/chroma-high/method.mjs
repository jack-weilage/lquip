// Harness methods for the multi-number codec (bench/lab/tchigh) with a chroma-heavier bit allocation.
import { configs } from "../../tchigh/configs.mjs";
import { build } from "../../tchigh/gen.mjs";

export async function method(base, pool, weight) {
	const codec = await build({ ...configs[base], chromaPool: pool, chromaWeight: weight });
	const chroma = codec.comps.filter((c) => c.ch > 0).length;
	return {
		id: `lab-chromahi-${base}-p${pool.join("x")}-w${weight}`,
		description: `tchigh ${base} with chroma cosines up to ${pool.join("x")} at allocation weight ${weight}: ${codec.comps.length} coefficients, ${chroma} of them chroma`,
		bits: Math.round(codec.bits * 10) / 10,
		element: "img",
		css: codec.css,
		encode: codec.encode,
	};
}
