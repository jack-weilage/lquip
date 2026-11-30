// Re-encodes 8 images (4 corpus, 4 holdout) of three methods with encodeLab() directly, i.e. without the lab's disk
// cache, and compares the attribute with the one the harness recorded in bench/out/<id>/results*.json.
//   bun bench/lab/verify/tchigh-report/nocache.mjs [config ...]
import { readFileSync } from "node:fs";
import { prepareImage } from "../../codec/lib.mjs";
import { configs } from "../../tchigh/configs.mjs";
import { build } from "../../tchigh/gen.mjs";
const ROOT = new URL("../../../", import.meta.url).pathname;
const names = process.argv.slice(2).filter((a) => configs[a]);
const picks = { corpus: ["kodim03", "kodim19", "p-portrait-1", "p-wide-1"], holdout: null };
for (const name of names.length ? names : ["s149-n12x8", "f265-n12x8", "pcm170-n10x7-q4"]) {
	const codec = await build(configs[name]);
	let same = 0, total = 0, ms = 0;
	for (const corpus of ["corpus", "holdout"]) {
		const res = JSON.parse(readFileSync(`${ROOT}out/lab-tchigh-${name}/${corpus === "corpus" ? "results.json" : "results.holdout.json"}`, "utf8"));
		const rows = picks[corpus] ? res.perImage.filter((p) => picks[corpus].includes(p.name)) : [0, 13, 27, 49].map((i) => res.perImage[i]);
		for (const p of rows) {
			const dir = `${ROOT}images/${corpus}/`;
			const ext = ["jpg", "png", "jpeg", "webp"].find((e) => { try { readFileSync(`${dir}${p.name}.${e}`); return true; } catch { return false; } });
			const img = await prepareImage(`${dir}${p.name}.${ext}`);
			const t0 = performance.now();
			const e = codec.encodeLab(img.lab32, img.w32, img.h32);
			ms += performance.now() - t0;
			const attr = `l="${codec.wrap(e.idx).attrs.l}"`;
			total++;
			if (attr === p.payload) same++;
			else console.log(`  ${name} ${corpus}:${p.name} DIFFERS\n    fresh    ${attr}\n    recorded ${p.payload}`);
		}
	}
	console.log(`${name.padEnd(18)} ${same}/${total} fresh encodes equal the recorded payload, ${(ms / total).toFixed(0)} ms per encode`);
}
