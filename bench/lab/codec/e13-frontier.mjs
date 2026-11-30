// E13: the frontier table from layouts.json with the fast metric path (same numbers as the harness
// to ~0.01 dE). Usage: bun e13-frontier.mjs [keyRegex] [mode]
import { aggregate, fastScore, fmt, labPlanarToRgb, loadCorpus } from "./lib.mjs";
import { instantiate, layouts } from "./oracle.mjs";
const images = await loadCorpus();
const re = new RegExp(process.argv[2] ?? ".");
const modes = (process.argv[3] ?? "cd1").split(",");
for (const [key, layout] of Object.entries(layouts)) {
	if (!re.test(key)) continue;
	for (const mode of modes) {
		const inst = instantiate(layout, { mode });
		const res = aggregate(images.map((img) => {
			const recon = inst.fit(img);
			return fastScore(img, labPlanarToRgb(recon(img.w32, img.h32)), labPlanarToRgb(recon(img.w64, img.h64)));
		}));
		console.log(`${key.padEnd(9)} ${String(layout.bits).padStart(3)}b ${mode.padEnd(5)} | ${fmt(res)}`);
	}
}
