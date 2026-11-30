// Usage: bun bench/lab/newcss/pixdiff.mjs <idA> <idB> — compares bench/out/<id>/renders/*.png byte-for-byte in pixel space.
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
const [a, b] = process.argv.slice(2);
const out = new URL("../../out/", import.meta.url).pathname;
const files = (await readdir(join(out, a, "renders"))).filter((f) => f.endsWith(".png"));
let total = 0, diffPx = 0, maxDiff = 0, filesDiff = 0;
for (const f of files) {
	const [x, y] = await Promise.all([a, b].map((id) => sharp(join(out, id, "renders", f)).removeAlpha().raw().toBuffer()));
	if (x.length !== y.length) { console.log("size mismatch", f); continue; }
	let d = 0;
	for (let i = 0; i < x.length; i += 3) {
		const m = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
		if (m) { d++; if (m > maxDiff) maxDiff = m; }
	}
	total += x.length / 3; diffPx += d; if (d) filesDiff++;
}
console.log(`${a} vs ${b}: ${files.length} files, ${filesDiff} differ, ${diffPx}/${total} px differ (${(100 * diffPx / total).toFixed(4)}%), max channel diff ${maxDiff}`);
