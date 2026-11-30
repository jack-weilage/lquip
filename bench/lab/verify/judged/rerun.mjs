// Re-runs headline methods on both image sets and keeps a per-set copy of the renders.
import { cp, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { OUT_DIR, runMethod } from "../../../lib/harness.mjs";

const HERE = import.meta.dirname;
export const LOW = [
	"baseline", "lab-enc20-cast", "lab-tclow-sep-d6", "lab-tclow-dct-d8", "lab-tclow-dct-d10",
	"lab-critic-prog-p16-l15-f19", "lab-tclow-dct-d16", "lab-font2-n6", "lab-font2-n12", "lab-font2-n14",
	"lab-priorart-lumagrid-4x3-attr", "oracle-grid-4x3",
];
export const HIGH = [
	"lab-priorart-lumagrid-5x4-51b", "lab-font2-n24", "lab-tchigh-s103-n10x7", "lab-priorart-lumagrid-6x4-84b",
	"lab-tchigh-s149-n12x8", "lab-tchigh-s149-n12x8-blobs", "lab-font2-n48", "lab-tchigh-pcm170-n10x7-q4",
	"lab-tchigh-f199-n12x8", "lab-priorart-lumagrid-8x6-180b", "lab-tchigh-f265-n12x8", "lab-font2-n96",
	"lab-priorart-lumagrid-12x8-227b", "lab-priorart-ref-datauri-webp-16", "oracle-grid-8x6",
];
if (import.meta.main) {
	const rows = [];
	for (const corpus of ["corpus", "holdout"]) {
		for (const id of [...LOW, ...HIGH]) {
			try {
				const r = await runMethod(id, { corpus, quiet: true });
				const dest = join(HERE, "renders", corpus, id);
				await mkdir(dest, { recursive: true });
				await cp(join(OUT_DIR, id, "renders"), dest, { recursive: true });
				const a = r.aggregate;
				rows.push({ id, corpus, dE: a.dE, ssim: a.ssim, psnr: a.psnr, dEBlur: a.dEBlur, bytes: a.bytesMean, css: r.css, element: r.element, perImage: r.perImage.map((p) => ({ name: p.name, dE: p.dE, ssim: p.ssim, bytes: p.bytes })) });
				console.log(`${corpus} ${id}: dE ${a.dE.toFixed(2)} ssim ${a.ssim.toFixed(3)} @ ${a.bytesMean.toFixed(1)} B, errors ${r.consoleErrors.length}`);
			} catch (error) {
				console.log(`${corpus} ${id}: FAILED ${error.message}`);
			}
			await writeFile(join(HERE, "rerun.json"), JSON.stringify(rows));
		}
	}
}
