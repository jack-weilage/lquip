// zoom.mjs: side-by-side full-res renders of one image for several methods, with a contrast-amplified Laplacian row.
import sharp from "sharp";
import { join } from "node:path";
import { OUT_DIR } from "../../lib/harness.mjs";
const [img, out, ...ids] = process.argv.slice(2);
const tiles = [];
let x = 0, H = 0;
for (const id of ids) {
	const p = join(OUT_DIR, id, "renders", `${img}.png`);
	const { data, info } = await sharp(p).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	const { width: w, height: h } = info;
	const lap = Buffer.alloc(w * h);
	for (let y = 1; y < h - 1; y++) for (let xx = 1; xx < w - 1; xx++) {
		const g = (i) => data[i * 3 + 1];
		const i = y * w + xx;
		lap[i] = Math.max(0, Math.min(255, 128 + 12 * (4 * g(i) - g(i - 1) - g(i + 1) - g(i - w) - g(i + w))));
	}
	tiles.push({ input: p, left: x, top: 0 });
	tiles.push({ input: await sharp(lap, { raw: { width: w, height: h, channels: 1 } }).png().toBuffer(), left: x, top: h + 4 });
	x += w + 4; H = Math.max(H, 2 * h + 4);
}
await sharp({ create: { width: x, height: H, channels: 3, background: "#fff" } }).composite(tiles).png().toFile(out);
console.log(out);
