// Check 4: are the stored payloads reproducible without the on-disk encode caches, and how fast are the encoders?
//   bun repro.mjs   -> out-repro.json
// The encoders are called directly (codec.encodeLab / P.encodeAll + P.choose / createEncoder().encode): the cached
// harness encode() of the tclow and prog methods is never used, and nothing is written to any cache directory.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { BENCH_DIR, loadCorpus } from "../../../lib/harness.mjs";
import { prepareImage } from "../../codec/lib.mjs";
import { configs } from "../../tclow/configs.mjs";
import { build } from "../../tclow/gen.mjs";
import { buildProg } from "../../critic/prog.mjs";
import { createEncoder } from "../../enc20/encoder.mjs";
import { generateLQIP } from "../../../../src/index.ts";

const REPS = 3;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const storedPayloads = (id, set) => Object.fromEntries(JSON.parse(readFileSync(join(BENCH_DIR, "out", id, set === "corpus" ? "results.json" : `results.${set}.json`), "utf8")).perImage.map((r) => [r.name, r.payload.match(/(?:l="|--lqip:)(-?\d+)/)[1]]));

const sets = {};
for (const set of ["corpus", "holdout"]) {
	const images = await loadCorpus(null, set);
	// 12 per set, spread evenly over the sorted list
	const pick = Array.from({ length: 12 }, (_, i) => images[Math.floor((i * images.length) / 12)]);
	sets[set] = { images, pick: new Set(pick.map((i) => i.name)) };
}
const prepared = new Map();
const prep = async (img) => { if (!prepared.has(img.path)) prepared.set(img.path, await prepareImage(img.path)); return prepared.get(img.path); };
const small = async (path) => { const { data, info } = await sharp(path, { autoOrient: true }).resize({ width: 64, height: 64, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, info }; };

// encoders: name -> { id(s), encode(img) -> payload string, timed part only }
const enc = [];
for (const name of ["sep-d6", "dct-d8", "dct-d10", "dct-d16"]) {
	const codec = await build(configs[name]);
	enc.push({ ids: [`lab-tclow-${name}`], load: prep, run: (p) => String(codec.encodeLab(p.lab32, p.w32, p.h32).payload) });
}
{
	const P = await buildProg("p16");
	enc.push({ ids: ["lab-critic-prog-p16-l15-f19"], load: prep, run: (p) => String(P.choose(P.encodeAll(p.lab32, p.w32, p.h32), 0.15, Infinity, 19).payload) });
}
{
	const e = createEncoder({});
	const smalls = new Map();
	enc.push({ ids: ["lab-enc20-cast", "lab-enc20-fn", "lab-enc20-attr"], load: async (img) => { if (!smalls.has(img.path)) smalls.set(img.path, await small(img.path)); return smalls.get(img.path); }, run: (s) => String(e.encode(s.data, s.info.width, s.info.height, s.info.channels)) });
}

const report = [];
// reference inside the same run: the shipped library encoder end to end (file -> integer)
const refTimes = [];
for (const encoder of enc) {
	const out = { ids: encoder.ids, sets: {} };
	const times = []; // per image median over REPS, the 12+12 subset
	const allTimes = [];
	let nondeterministic = 0;
	for (const set of ["corpus", "holdout"]) {
		const stored = encoder.ids.map((id) => storedPayloads(id, set));
		const mism = [];
		let n = 0;
		for (const img of sets[set].images) {
			const input = await encoder.load(img);
			const inPick = sets[set].pick.has(img.name);
			const reps = inPick ? REPS : 1;
			const ts = [];
			let first = null;
			for (let r = 0; r < reps; r++) {
				const t0 = performance.now();
				const p = encoder.run(input);
				ts.push(performance.now() - t0);
				if (first == null) first = p; else if (p !== first) nondeterministic++;
			}
			if (inPick) times.push(median(ts));
			allTimes.push(ts[ts.length - 1]);
			n++;
			stored.forEach((s, k) => { if (s[img.name] !== first) mism.push({ id: encoder.ids[k], image: img.name, stored: s[img.name], fresh: first, subset: inPick }); });
		}
		out.sets[set] = { images: n, mismatches: mism };
	}
	out.msMedianSubset = median(times);
	out.msMinSubset = Math.min(...times);
	out.msMaxSubset = Math.max(...times);
	out.msMeanSubset = times.reduce((a, b) => a + b, 0) / times.length;
	out.msMedianAll98 = median(allTimes);
	out.nondeterministic = nondeterministic;
	// reference timing right after this encoder: shipped generateLQIP on 6 corpus images
	const rt = [];
	for (const img of sets.corpus.images.slice(0, 6)) { const t0 = performance.now(); await generateLQIP(img.path); rt.push(performance.now() - t0); }
	out.refShippedMsMedian = median(rt);
	refTimes.push(out.refShippedMsMedian);
	report.push(out);
	const mm = [...out.sets.corpus.mismatches, ...out.sets.holdout.mismatches];
	console.log(`${encoder.ids.join(", ")}: corpus ${out.sets.corpus.images - out.sets.corpus.mismatches.length / encoder.ids.length}/${out.sets.corpus.images} identical, holdout ${out.sets.holdout.images - out.sets.holdout.mismatches.length / encoder.ids.length}/${out.sets.holdout.images} identical; repeat-run differences ${nondeterministic}; encode ms/image on the 12+12 subset: median ${out.msMedianSubset.toFixed(2)} mean ${out.msMeanSubset.toFixed(2)} min ${out.msMinSubset.toFixed(2)} max ${out.msMaxSubset.toFixed(2)} (all 98, single pass: median ${out.msMedianAll98.toFixed(2)}); reference shipped generateLQIP incl. file decode ${out.refShippedMsMedian.toFixed(1)} ms`);
	for (const x of mm.slice(0, 12)) console.log(`   MISMATCH ${x.id} ${x.image}: stored ${x.stored} fresh ${x.fresh}`);
}
// image preparation cost (not part of the encoder numbers above)
{
	const imgs = sets.corpus.images.slice(0, 12);
	const a = [];
	const b = [];
	for (const img of imgs) { let t0 = performance.now(); await prepareImage(img.path); a.push(performance.now() - t0); t0 = performance.now(); await small(img.path); b.push(performance.now() - t0); }
	console.log(`image preparation (sharp): tclow/prog prepareImage median ${median(a).toFixed(1)} ms, enc20 64px copy median ${median(b).toFixed(1)} ms`);
	report.push({ prepareImageMs: median(a), smallMs: median(b) });
}
writeFileSync(new URL("./out-repro.json", import.meta.url), JSON.stringify(report, null, 1));
