// Parameter sweeps on the model side: bun bench/lab/tclow/sweep.mjs <config> key=[v1,v2,...] [key=[...]] [fixed=value]
import { loadCorpus } from "../codec/lib.mjs";
import { configs } from "./configs.mjs";
import { evaluate } from "./eval.mjs";
const [name, ...rest] = process.argv.slice(2);
const axes = rest.map((a) => { const i = a.indexOf("="); return [a.slice(0, i), JSON.parse(a.slice(i + 1))]; });
const images = await loadCorpus();
const combos = axes.reduce((acc, [k, vs]) => acc.flatMap((c) => (Array.isArray(vs) && k !== "nodes1" ? vs : [vs]).map((v) => ({ ...c, [k]: v }))), [{}]);
for (const over of combos) {
	try {
		const r = await evaluate({ ...configs[name], ...over }, { images });
		console.log(`${name} ${JSON.stringify(over).padEnd(40)} dE ${r.dE.toFixed(3)} ssim ${r.ssim.toFixed(3)} psnr ${r.psnr.toFixed(2)} | ${r.codec.bits.toFixed(1)}b ${(r.digits + 4).toFixed(2)}B | artefact x ${r.oobX.toFixed(3)} y ${r.oobY.toFixed(3)} | br ${(await import("node:zlib")).brotliCompressSync(Buffer.from(r.codec.css)).length}`);
	} catch (e) { console.log(name, JSON.stringify(over), "ERR", e.message); }
}
