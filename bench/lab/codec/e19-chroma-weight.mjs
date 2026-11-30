// E19: "visually balanced" variants: chroma-safe layouts with a larger chroma weight in the bit
// allocation (more a/b AC components). dE price vs chroma-error gain. Appends pcav-* to layouts-safe.json.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildSafeCodec, chromaStats } from "./e18-chroma-safe.mjs";
import { LAB, loadCorpus } from "./lib.mjs";
import { trainDct } from "./rd.mjs";
const images = await loadCorpus();
const rows = await trainDct();
const file = join(LAB, "layouts-safe.json");
const out = JSON.parse(await readFile(file, "utf8"));
const r5 = (v) => Array.from(v, (x) => Math.round(x * 1e5) / 1e5);
for (const B of [32, 48, 64, 96, 128]) for (const cw of [2, 6, 12, 24]) {
	const codec = buildSafeCodec("pca", rows, B, { chromaDc: [3, B >= 48 ? 4 : 3], p: 4, chromaWeight: cw });
	const s = chromaStats(images, codec);
	const part = (c) => codec.sel.map((x, i) => (x.c === c ? codec.bits[i] : null)).filter((b) => b != null).join("");
	console.log(`${B}b chroma weight ${String(cw).padStart(2)} | dE ${s.dE.toFixed(2)} ssim ${s.ssim.toFixed(3)} psnr ${s.psnr.toFixed(2)} dEBlur ${s.dEBlur.toFixed(2)} | mean chroma err ${s.dC.toFixed(2)} | L[${part(0)}] a[${part(1)}] b[${part(2)}]`);
	if (cw === 6) out[`pcav-${B}`] = { kind: "pcag", bits: B, space: "oklab", portrait: "stretch", comps: codec.sel.map((x, i) => ({ ch: "Lab"[x.c], k: x.k, bits: codec.bits[i], levels: r5(codec.levels[i]) })), gain: { bits: 2, levels: r5(codec.gains), appliesTo: "levels of every component except k=0" } };
}
await writeFile(file, JSON.stringify(out, null, 1));
