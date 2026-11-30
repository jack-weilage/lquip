// Where do the filter decoders change a loaded image? interior (>=3 device px inside the border box) vs edge.
import { raw, OUT, sharp } from "./lib.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const id = process.argv[2] ?? "tchigh-s103-n10x7";
for (const dpr of [1, 1.5, 2]) {
	const res = JSON.parse(readFileSync(join(OUT, `check2-dpr${dpr}.json`), "utf8"))["lab-" + id];
	const a = await raw(readFileSync(join(OUT, `c2-dpr${dpr}`, "none.off.png"))), b = await raw(readFileSync(join(OUT, `c2-dpr${dpr}`, id + ".on.png")));
	for (const sc of ["block", "inline-default", "fractional", "cover-300sq", "radius-only", "scaled-1.37", "rotated", "shadow-outline"]) {
		const r = res[sc].rect; // css px, border box (axis-aligned bounds for transformed)
		const x0 = r.x * dpr, y0 = r.y * dpr, x1 = (r.x + r.w) * dpr, y1 = (r.y + r.h) * dpr;
		let inner = 0, innerMax = 0, edge = 0, edgeMax = 0, outside = 0, outMax = 0, innerSum = 0, innerN = 0;
		const cx0 = Math.floor(x0 / (440 * dpr)) * 440 * dpr, cy0 = Math.floor(y0 / (440 * dpr)) * 440 * dpr;
		for (let y = cy0; y < cy0 + 440 * dpr; y++) for (let x = cx0; x < cx0 + 440 * dpr; x++) {
			const i = (y * a.w + x) * 4;
			const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
			const isIn = x >= x0 + 3 && x < x1 - 3 && y >= y0 + 3 && y < y1 - 3;
			const isBox = x >= x0 - 1 && x < x1 + 1 && y >= y0 - 1 && y < y1 + 1;
			if (isIn) { innerN++; innerSum += d; }
			if (!d) continue;
			if (isIn) { inner++; innerMax = Math.max(innerMax, d); } else if (isBox) { edge++; edgeMax = Math.max(edgeMax, d); } else { outside++; outMax = Math.max(outMax, d); }
		}
		console.log(`dpr ${dpr} ${sc.padEnd(16)} interior ${inner} px (max ${innerMax}, mean ${(innerSum / innerN).toFixed(3)}, ${(100 * inner / innerN).toFixed(2)}%)  edge ${edge} (max ${edgeMax})  outside-box ${outside} (max ${outMax})`);
	}
}
