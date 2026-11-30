// Dumps the encoder targets (the image at 32 px on its longest side, exactly as bench/lab/wildcards/sandbox.mjs
// loads it for the font2 encoder) for the three image sets, so the Python lab code sees the same pixels.
//   bun bench/lab/font3/export-targets.mjs
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, parse } from "node:path";
import { loadTarget } from "../wildcards/sandbox.mjs";
const HERE = import.meta.dirname;
const BENCH = join(HERE, "..", "..");
const sets = { corpus: join(BENCH, "images", "corpus"), holdout: join(BENCH, "images", "holdout"), train: join(HERE, "..", "codec", "train") };
mkdirSync(join(HERE, "cache"), { recursive: true });
for (const [name, dir] of Object.entries(sets)) {
	const out = [];
	for (const f of readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/.test(f)).sort()) {
		const path = join(dir, f);
		const t = await loadTarget(path, 32);
		const u8 = Buffer.from(Uint8Array.from(t.rgb, (v) => Math.round(v * 255)));
		out.push({ name: parse(f).name, path, w: t.w, h: t.h, renderW: t.renderW, renderH: t.renderH, rgb: u8.toString("base64") });
	}
	writeFileSync(join(HERE, "cache", `targets-${name}.json`), JSON.stringify(out));
	console.log(name, out.length);
}
// 96 px copies of the two evaluation sets, for the model-side "spurious structure" measure (as bench/lab/critic/metrics.mjs takes it).
import sharp from "sharp";
for (const name of ["corpus", "holdout"]) {
	const out = [];
	for (const f of readdirSync(sets[name]).filter((f) => /\.(jpe?g|png|webp)$/.test(f)).sort()) {
		const path = join(sets[name], f);
		const meta = await sharp(path).metadata();
		const s = 96 / Math.max(meta.width, meta.height);
		const w = Math.max(1, Math.round(meta.width * s)), h = Math.max(1, Math.round(meta.height * s));
		const raw = await sharp(path).removeAlpha().toColourspace("srgb").resize({ width: w, height: h, fit: "fill" }).raw().toBuffer();
		out.push({ name: parse(f).name, w, h, rgb: raw.toString("base64") });
	}
	writeFileSync(join(HERE, "cache", `targets96-${name}.json`), JSON.stringify(out));
}
