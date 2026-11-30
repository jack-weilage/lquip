// Check 7b: re-encode the holdout WITHOUT the font2 encode cache (encodeTarget is uncached), compare payloads with
// the cached ones the official method emits, then render through the real harness renderer and score.
import { loadCorpus, loadMethod, renderInBrowser, score, serializePayload } from "../../../lib/harness.mjs";
import { methodFor } from "../../font2/methods.mjs";
import { NAMES } from "../../font2/fontvq2.mjs";
import { loadTarget } from "../../font2/codec.mjs";
import { ALPHABET } from "../../font2/lib.mjs";
const corpus = process.argv[2] ?? "holdout";
const images = await loadCorpus(undefined, corpus);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
for (const N of [6, 12, 14, 24, 48, 96]) {
	const official = await loadMethod(`lab-font2-n${N}`);
	const m = await methodFor({ shape: "3x2", sigma: 0.85, mode: "mix", cw: 3, init: "ls", N });
	const payloads = []; let same = 0;
	const t0 = performance.now();
	for (const im of images) {
		const t = await loadTarget(im.path, 32);
		const { g, idx } = m.encodeTarget(t);
		const enc = { attrs: { [NAMES[g.Ws - 1]]: idx.map((k) => ALPHABET[k]).join("") } };
		const cached = await official.encode(im.path, {});
		if (JSON.stringify(cached) === JSON.stringify(enc)) same++;
		payloads.push(serializePayload(enc));
	}
	const ms = (performance.now() - t0) / images.length;
	const { renders, errors } = await renderInBrowser({ element: "div", css: official.css }, images, payloads);
	const s = []; for (let i = 0; i < images.length; i++) s.push(await score(images[i], renders[i]));
	console.log(`n${N} ${corpus} fresh-encode: dE ${mean(s.map((x) => x.dE)).toFixed(2)} ssim ${mean(s.map((x) => x.ssim)).toFixed(3)} psnr ${mean(s.map((x) => x.psnr)).toFixed(2)} dEBlur ${mean(s.map((x) => x.dEBlur)).toFixed(2)} | ${mean(payloads.map((p) => p.bytes)).toFixed(1)} B (max ${Math.max(...payloads.map((p) => p.bytes))}) | payload identical to cache ${same}/${images.length} | css identical to official: ${m.css === official.css} | ${ms.toFixed(0)} ms/img (incl. cache read) | errors ${errors.length}`);
}
