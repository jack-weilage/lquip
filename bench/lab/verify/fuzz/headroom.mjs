// Extra: do the grid-dE-optimal payloads found by brute force (enc20check.mjs, part A) also score better in the
// real harness (Chromium, 384 px render, dE at 32 px) than what the default encoder returns?
import { readFileSync } from "node:fs";
import { loadCorpus, loadMethod, renderInBrowser, score } from "../../../lib/harness.mjs";
const A = JSON.parse(readFileSync(new URL("./out-enc20.json", import.meta.url), "utf8")).A;
const method = await loadMethod("lab-enc20-cast");
const images = [...(await loadCorpus(null, "corpus")), ...(await loadCorpus(null, "holdout"))].filter((i) => A.some((a) => a.image === i.name));
const run = async (key) => {
	const payloads = images.map((img) => ({ attrs: { style: `--lqip:${A.find((a) => a.image === img.name)[key]}` }, inner: "" }));
	const { renders } = await renderInBrowser(method, images, payloads);
	return Promise.all(images.map((img, i) => score(img, renders[i])));
};
const d = await run("defaultEncoder");
const s1 = await run("stage1");
const b = await run("bestDEPayload");
let sd = 0, sb = 0, s1s = 0;
images.forEach((img, i) => { const a = A.find((x) => x.image === img.name); sd += d[i].dE; sb += b[i].dE; s1s += s1[i].dE; console.log(`${img.name.padEnd(12)} default ${a.defaultEncoder} dE ${d[i].dE.toFixed(2)} ssim ${d[i].ssim.toFixed(3)} | stage1 ${a.stage1} dE ${s1[i].dE.toFixed(2)} | brute-force grid-dE optimum ${a.bestDEPayload} dE ${b[i].dE.toFixed(2)} ssim ${b[i].ssim.toFixed(3)}`); });
console.log(`mean harness dE over ${images.length} images: default ${(sd / images.length).toFixed(3)}, stage 1 only ${(s1s / images.length).toFixed(3)}, brute-force optimum ${(sb / images.length).toFixed(3)}`);
