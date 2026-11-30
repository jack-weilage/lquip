// Encoder time per image (analysis by synthesis only, image loading excluded), mean over the corpus.
import { loadCorpus } from "../codec/lib.mjs";
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";
const images = await loadCorpus();
for (const name of process.argv.slice(2)) {
	const codec = await build(configs[name]);
	for (const img of images.slice(0, 4)) codec.encodeLab(img.lab32, img.w32, img.h32); // warm up
	const t0 = performance.now();
	for (const img of images) codec.encodeLab(img.lab32, img.w32, img.h32);
	console.log(`${name.padEnd(20)} ${((performance.now() - t0) / images.length).toFixed(1)} ms/image`);
}
