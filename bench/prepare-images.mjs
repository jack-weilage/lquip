// Normalises the downloaded corpus: every image becomes a JPEG of at most 512px on its longest side.
import { mkdir, readdir } from "node:fs/promises";
import { join, parse } from "node:path";
import sharp from "sharp";

const [rawDir, outDir] = process.argv.slice(2);
await mkdir(outDir, { recursive: true });
for (const file of (await readdir(rawDir)).sort()) {
	const out = join(outDir, `${parse(file).name}.jpg`);
	await sharp(join(rawDir, file), { autoOrient: true })
		.resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true })
		.jpeg({ quality: 88, mozjpeg: true })
		.toFile(out);
}
console.log((await readdir(outDir)).length, "images");
