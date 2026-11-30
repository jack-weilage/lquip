// bun rerun-ids.mjs id1 id2 ...   re-runs methods on both sets and keeps per-set render copies + per-image rows.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT_DIR, runMethod } from "../../../lib/harness.mjs";
const HERE = import.meta.dirname;
const file = join(HERE, "rerun.json");
const rows = JSON.parse(await readFile(file, "utf8"));
for (const corpus of ["corpus", "holdout"]) {
	for (const id of process.argv.slice(2)) {
		const r = await runMethod(id, { corpus, quiet: true });
		const dest = join(HERE, "renders", corpus, id);
		await mkdir(dest, { recursive: true });
		await cp(join(OUT_DIR, id, "renders"), dest, { recursive: true });
		const a = r.aggregate;
		const row = { id, corpus, dE: a.dE, ssim: a.ssim, psnr: a.psnr, dEBlur: a.dEBlur, bytes: a.bytesMean, css: r.css, element: r.element, perImage: r.perImage.map((p) => ({ name: p.name, dE: p.dE, ssim: p.ssim, bytes: p.bytes })) };
		const at = rows.findIndex((x) => x.id === id && x.corpus === corpus);
		if (at >= 0) rows[at] = row; else rows.push(row);
		console.log(`${corpus} ${id}: dE ${a.dE.toFixed(2)} ssim ${a.ssim.toFixed(3)} @ ${a.bytesMean.toFixed(1)} B`);
		await writeFile(file, JSON.stringify(rows));
	}
}
