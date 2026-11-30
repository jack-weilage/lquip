// are the stored harness renders of the three enc20 stylesheets pixel-identical?
import { readdirSync } from "node:fs";
import sharp from "sharp";
const dir = (id) => new URL(`../../../out/${id}/renders/`, import.meta.url).pathname;
const names = readdirSync(dir("lab-enc20-cast"));
let n = 0, differ = 0, maxd = 0;
for (const f of names) {
	const a = await sharp(dir("lab-enc20-cast") + f).raw().toBuffer();
	for (const other of ["lab-enc20-fn", "lab-enc20-attr"]) {
		const b = await sharp(dir(other) + f).raw().toBuffer();
		n++;
		let d = a.length === b.length ? 0 : 999;
		if (!d) for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); if (e > d) d = e; }
		if (d) differ++;
		if (d > maxd) maxd = d;
	}
}
console.log(`${names.length} renders x 2 comparisons: ${differ} differ, max channel difference ${maxd}`);
