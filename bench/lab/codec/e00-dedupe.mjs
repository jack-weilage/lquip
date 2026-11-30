// E00: drop training images that are the same photograph as a corpus image (centre-crop thumbnails compared).
import { readdir, rename, mkdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { CORPUS_DIR } from "../../lib/harness.mjs";
import { LAB } from "./lib.mjs";

async function thumb(path) {
	const d = await sharp(path).resize({ width: 12, height: 8, fit: "cover" }).greyscale().raw().toBuffer();
	const v = Float64Array.from(d);
	const m = v.reduce((a, b) => a + b, 0) / v.length;
	let n = 0;
	for (let i = 0; i < v.length; i++) { v[i] -= m; n += v[i] * v[i]; }
	n = Math.sqrt(n) || 1;
	return v.map((x) => x / n);
}
const corpus = [];
for (const f of (await readdir(CORPUS_DIR)).filter((f) => f.startsWith("p-"))) corpus.push([f, await thumb(join(CORPUS_DIR, f))]);
for (const dirName of ["train", "trainp"]) {
	const dir = join(LAB, dirName);
	await mkdir(join(LAB, "train-excluded"), { recursive: true });
	let n = 0;
	for (const f of (await readdir(dir)).filter((f) => f.endsWith(".jpg"))) {
		const t = await thumb(join(dir, f));
		for (const [name, c] of corpus) {
			let dot = 0;
			for (let i = 0; i < t.length; i++) dot += t[i] * c[i];
			if (dot > 0.9) {
				console.log(dirName, f, "matches", name, dot.toFixed(3));
				await rename(join(dir, f), join(LAB, "train-excluded", `${dirName}-${f}`));
				n++;
				break;
			}
		}
	}
	console.log(dirName, "excluded", n, "remaining", (await readdir(dir)).length);
}
