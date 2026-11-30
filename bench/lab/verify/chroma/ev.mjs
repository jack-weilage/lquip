// Model-side evaluation of chroma-lab configs with colour metrics.
//   bun ev.mjs <tclow config name> 'k=v;k=v' 'k=v' ...     (each further argument is one variant; "-" = no override)
//   keys: any gen.mjs config field (JSON value); shorthands: w=chromaWeight, pool=chromaPool
//   post-encode decoder gain (encoder unaware): gdc=1.2, gac=1.3
import { brotliCompressSync } from "node:zlib";
import { configs } from "../../tclow/configs.mjs";
import { agg, fmt, loadSet, scoreModel } from "./common.mjs";
import { build } from "./gen.mjs";

export function parseVariant(v) {
	const over = {}, post = {};
	if (v && v !== "-") for (const part of v.split(";")) {
		const i = part.indexOf("=");
		const k = part.slice(0, i), val = JSON.parse(part.slice(i + 1));
		if (k === "w") over.chromaWeight = val; else if (k === "pool") over.chromaPool = val; else if (k === "gdc" || k === "gac") post[k] = val; else over[k] = val;
	}
	return { over, post };
}
export async function evalVariant(name, v, images, top = null) {
	const { over, post } = parseVariant(v);
	const codec = await build({ ...configs[name], ...over });
	let digits = 0;
	const rows = images.map((img) => {
		codec.decGain.dc = 1; codec.decGain.ac = 1;
		const e = codec.encodeLab(img.lab32, img.w32, img.h32);
		digits += String(e.payload).length;
		codec.decGain.dc = post.gdc ?? 1; codec.decGain.ac = post.gac ?? 1;
		return { ...scoreModel(img, (w, h) => codec.render(e.payload, w, h)), payload: e.payload };
	});
	codec.decGain.dc = 1; codec.decGain.ac = 1;
	return { codec, rows, all: agg(rows), top: top ? agg(rows.filter((r) => top.includes(r.name))) : null, bytes: digits / images.length + 4 };
}
// the 12 corpus images with the highest mean source chroma (fixed list, from oracle.mjs)
export const TOP12 = "p-land-2 p-square-1 kodim02 p-land-1 p-land-6 kodim23 p-land-12 kodim04 p-square-2 p-land-14 p-land-10 p-land-11".split(" ");
if (import.meta.main) {
	const images = await loadSet("corpus");
	const [name, ...variants] = process.argv.slice(2);
	for (const v of variants.length ? variants : ["-"]) {
		const r = await evalVariant(name, v, images, TOP12);
		console.log(`${name} ${v.padEnd(28)} ${fmt(r.all)} | top12 dE ${r.top.dE.toFixed(2)} chroma ${r.top.chroma.toFixed(2)} sat ${r.top.sat.toFixed(2)} | ${r.bytes.toFixed(1)} B, css ${brotliCompressSync(Buffer.from(r.codec.css)).length} br\n      ${r.codec.layout}`);
	}
}
