// Named chroma-lab configs (overrides on top of the tclow configs of the same payload size).
//   cfl: [3,3]  = chroma-from-luma with 3-level a and b slopes
//   cl: 0.5     = encoder objective dE + 0.5 * chroma-only distance
//   chromaWeight = weight of chroma distortion in the allocation (tclow default 2)
import { configs as tclow } from "../../tclow/configs.mjs";
const C = { cfl: [3, 3], cl: 0.5 };
export const configs = {
	"d10-cfl": { ...tclow["dct-d10"], ...C },
	"d12-cfl": { ...tclow["dct-d12"], ...C },
	"d16-cfl": { ...tclow["dct-d16"], ...C },
	"d16-cfl-w12": { ...tclow["dct-d16"], ...C, chromaWeight: 12 },
	// same pixels as d16-cfl / d10-cfl with the color-mix form of the decoder (two endpoint colours per row)
	"d16-cfl-mix": { ...tclow["dct-d16"], ...C, cflForm: "mix" },
	"d10-cfl-mix": { ...tclow["dct-d10"], ...C, cflForm: "mix" },
	// allocation only, no decoder change (reference point for "why is allocation alone weak")
	"d16-w12": { ...tclow["dct-d16"], chromaWeight: 12 },
	// fuzz probes
	"d10-cfl33": { ...tclow["dct-d10"], cfl: [3, 3] },
	"d10-cfl55": { ...tclow["dct-d10"], cfl: [5, 5] },
};
