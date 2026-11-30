// Check 3: JS model versus Chromium on every corpus and holdout payload of the methods under test.
//   bun modelvs.mjs  -> out-modelvs.json
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { BENCH_DIR, loadCorpus, loadMethod, renderInBrowser, score } from "../../../lib/harness.mjs";
import { prepareImage } from "../../codec/lib.mjs";
import { meanDist } from "../../tclow/lib.mjs";
import { all } from "./methods.mjs";

const only = process.argv[2];
const report = [];
for (const m of await all()) {
	if (only && !m.id.includes(only)) continue;
	const method = await loadMethod(m.id);
	if (method.css !== m.css) throw new Error(`${m.id}: registry stylesheet differs from the method's`);
	for (const set of ["corpus", "holdout"]) {
		const stored = JSON.parse(readFileSync(join(BENCH_DIR, "out", m.id, set === "corpus" ? "results.json" : `results.${set}.json`), "utf8"));
		const images = await loadCorpus(null, set);
		const payloads = images.map((img) => {
			const row = stored.perImage.find((r) => r.name === img.name);
			const num = row.payload.match(/(?:l="|--lqip:)(-?\d+)/)[1];
			return { num, attrs: m.carrier === "attr" ? { l: num } : { style: `--lqip:${num}` }, inner: "", row };
		});
		const { renders, errors } = await renderInBrowser(method, images, payloads);
		let sumAll = 0;
		let cntAll = 0;
		let maxAll = 0;
		let over4 = 0;
		let worst = null;
		let storedRenderDiff = 0;
		const rows = [];
		for (let i = 0; i < images.length; i++) {
			const img = images[i];
			const [w, h] = [img.renderWidth, img.renderHeight];
			const got = await sharp(renders[i]).removeAlpha().raw().toBuffer();
			// stored harness render of the same image (should be the same pixels)
			try {
				const old = await sharp(join(BENCH_DIR, "out", m.id, "renders", `${img.name}.png`)).removeAlpha().raw().toBuffer();
				if (old.length === got.length) { for (let k = 0; k < got.length; k++) { const d = Math.abs(old[k] - got[k]); if (d > storedRenderDiff) storedRenderDiff = d; } } else storedRenderDiff = Infinity;
			} catch { storedRenderDiff = NaN; }
			const model = m.render(Number(payloads[i].num), w, h);
			const buf = Buffer.alloc(w * h * 3);
			let sum = 0;
			let max = 0;
			for (let k = 0; k < buf.length; k++) {
				const v = Math.min(255, Math.max(0, model[k] * 255));
				buf[k] = Math.round(v);
				const d = Math.abs(got[k] - v);
				sum += d;
				if (d > max) max = d;
				if (d > 4) over4++;
			}
			sumAll += sum;
			cntAll += buf.length;
			if (max > maxAll) { maxAll = max; worst = `${img.name} (${payloads[i].num})`; }
			const modelPng = await sharp(buf, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
			const sModel = await score(img, modelPng);
			const sFresh = await score(img, renders[i]);
			// the model's own objective: mean Oklab distance of a 32 px model render against the 32 px source
			const prep = await prepareImage(img.path);
			const m32 = Float64Array.from(m.render(Number(payloads[i].num), prep.w32, prep.h32), (v) => Math.min(1, Math.max(0, v)));
			const dE32 = meanDist(prep.lab32, m32) * 100;
			rows.push({ name: img.name, payload: payloads[i].num, pixMean: sum / buf.length, pixMax: max, dEHarnessStored: payloads[i].row.dE, dEHarnessFresh: sFresh.dE, dEModel384: sModel.dE, dEModel32: dE32, ssimStored: payloads[i].row.ssim, ssimModel384: sModel.ssim });
		}
		const mean = (k) => rows.reduce((a, r) => a + r[k], 0) / rows.length;
		const maxAbs = (a, b) => Math.max(...rows.map((r) => Math.abs(r[a] - r[b])));
		const line = { id: m.id, set, images: rows.length, pixMean: sumAll / cntAll, pixMax: maxAll, worst, over4Pct: (over4 / cntAll) * 100, storedRenderMaxDiff: storedRenderDiff, dEHarnessStored: mean("dEHarnessStored"), dEHarnessFresh: mean("dEHarnessFresh"), dEModel384: mean("dEModel384"), dEModel32: mean("dEModel32"), maxPerImage_dE_model384_vs_stored: maxAbs("dEModel384", "dEHarnessStored"), maxPerImage_dE_model32_vs_stored: maxAbs("dEModel32", "dEHarnessStored"), ssimStored: mean("ssimStored"), ssimModel384: mean("ssimModel384"), aggregateStored: stored.aggregate.dE, consoleErrors: errors.length };
		report.push({ ...line, rows });
		console.log(`${m.id.padEnd(28)} ${set.padEnd(7)} n=${rows.length} | pixel diff mean ${line.pixMean.toFixed(3)} max ${line.pixMax.toFixed(1)} (>4: ${line.over4Pct.toFixed(4)}%, worst ${worst}) | stored render vs fresh max ${storedRenderDiff} | dE stored ${line.dEHarnessStored.toFixed(3)} fresh ${line.dEHarnessFresh.toFixed(3)} model@384 ${line.dEModel384.toFixed(3)} model@32 ${line.dEModel32.toFixed(3)} | max per-image |model384-stored| ${line.maxPerImage_dE_model384_vs_stored.toFixed(3)} |model32-stored| ${line.maxPerImage_dE_model32_vs_stored.toFixed(3)} | ssim stored ${line.ssimStored.toFixed(3)} model ${line.ssimModel384.toFixed(3)}`);
	}
}
writeFileSync(new URL(only ? `./out-modelvs-${only}.json` : "./out-modelvs.json", import.meta.url), JSON.stringify(report, null, 1));
