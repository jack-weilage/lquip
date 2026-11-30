// Max per-channel pixel difference between two methods' renders.
import sharp from "sharp"; import { readdir } from "node:fs/promises"; import { join } from "node:path";
const [a, b] = process.argv.slice(2); const base = new URL("../../out/", import.meta.url).pathname;
let max = 0, n = 0, diff = 0;
for (const f of await readdir(join(base, a, "renders"))) {
  const A = await sharp(join(base, a, "renders", f)).removeAlpha().raw().toBuffer(); const B = await sharp(join(base, b, "renders", f)).removeAlpha().raw().toBuffer();
  for (let i = 0; i < A.length; i++) { const d = Math.abs(A[i] - B[i]); if (d > max) max = d; if (d) diff++; n++; }
}
console.log(`max channel diff ${max}, differing samples ${diff}/${n}`);
