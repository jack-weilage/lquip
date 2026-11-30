// Glue shared by the three lab-priorart-gaubee-* harness methods.
import { readFile } from "node:fs/promises";
import { encodeAuto, encodeDual, encodeSingle } from "./gaubee.mjs";
import { loadTarget } from "./lib.mjs";

// frontend/lqip.css of Gaubee/lqip-blurhash, verbatim except for the selector: `.lqip` becomes
// `[style*="--lqip:"]` so per-image bytes are counted like the baseline (no class attribute).
const original = await readFile(new URL("./web/gaubee_lqip.css", import.meta.url), "utf8");
export const css = original.replace(/^\.lqip \{/m, '[style*="--lqip:"] {');
if (css === original) throw new Error("selector not found in gaubee css");

export function makeEncoder(kind) {
	return async (imagePath, { sharp }) => {
		const target = await loadTarget(imagePath, sharp, 24);
		const result = kind === "auto" ? encodeAuto(target) : kind === "single" ? encodeSingle(target, false) : encodeDual(target, false);
		return { style: `--lqip:${result.lqip};--lqipm:${result.lqipm}` };
	};
}
