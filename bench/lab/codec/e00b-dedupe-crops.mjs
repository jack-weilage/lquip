// E00b: same as E00 but for corpus images whose aspect differs from the 3:2 training crops.
import { readdir, rename } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { CORPUS_DIR } from "../../lib/harness.mjs";
import { LAB } from "./lib.mjs";
const norm = (d) => { const v = Float64Array.from(d); const m = v.reduce((a, b) => a + b, 0) / v.length; let n = 0; for (let i = 0; i < v.length; i++) { v[i] -= m; n += v[i] * v[i]; } n = Math.sqrt(n) || 1; return v.map((x) => x / n); };
const dir = join(LAB, "train");
let files = (await readdir(dir)).filter((f) => f.endsWith(".jpg"));
for (const f of (await readdir(CORPUS_DIR)).filter((f) => /^p-(portrait|square|wide)/.test(f))) {
	const meta = await sharp(join(CORPUS_DIR, f)).metadata();
	const a = meta.width / meta.height;
	const region = a < 1.5 ? { left: Math.round((96 - 64 * a) / 2), top: 0, width: Math.round(64 * a), height: 64 } : { left: 0, top: Math.round((64 - 96 / a) / 2), width: 96, height: Math.round(96 / a) };
	const c = norm(await sharp(join(CORPUS_DIR, f)).resize({ width: 10, height: 10, fit: "fill" }).greyscale().raw().toBuffer());
	let best = [0, ""];
	for (const t of files) {
		const m = await sharp(join(dir, t)).metadata();
		if (m.width !== 96) continue;
		const v = norm(await sharp(join(dir, t)).extract(region).resize({ width: 10, height: 10, fit: "fill" }).greyscale().raw().toBuffer());
		let dot = 0; for (let i = 0; i < v.length; i++) dot += v[i] * c[i];
		if (dot > best[0]) best = [dot, t];
	}
	console.log(f, a.toFixed(2), best[1], best[0].toFixed(3));
	if (best[0] > 0.93) { await rename(join(dir, best[1]), join(LAB, "train-excluded", `train-${best[1]}`)); files = files.filter((x) => x !== best[1]); }
}
console.log((await readdir(dir)).length);
