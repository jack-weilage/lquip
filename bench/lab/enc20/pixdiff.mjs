// Compares the saved harness renders of two methods pixel by pixel.
// Usage: bun bench/lab/enc20/pixdiff.mjs <reference-id> <id,id,...> [--corpus holdout]
import { join } from "node:path";
import sharp from "sharp";
import { loadCorpus, OUT_DIR } from "../../lib/harness.mjs";
const args = process.argv.slice(2);
const corpus = args.includes("--corpus") ? args[args.indexOf("--corpus") + 1] : "corpus";
const images = await loadCorpus(undefined, corpus);
const raw = (id, name) => sharp(join(OUT_DIR, id, "renders", `${name}.png`)).removeAlpha().raw().toBuffer();
for (const id of args[1].split(",")) {
	let px = 0, total = 0, max = 0;
	for (const image of images) {
		const [a, b] = await Promise.all([raw(args[0], image.name), raw(id, image.name)]);
		for (let i = 0; i < a.length; i += 3) {
			const m = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
			if (m) { px++; if (m > max) max = m; }
		}
		total += a.length / 3;
	}
	console.log(`${id} vs ${args[0]} (${corpus}, ${images.length} images): ${px} / ${total} px differ, max ${max}`);
}
