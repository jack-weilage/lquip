// E20: at ~20 bits the best luma components are all (u,0) or (0,v): L(x,y) = f(x) + g(y).
// Separable DCT layouts (gain + chroma-safe), ideal render vs "two crossed 1-D gradients" with few stops.
// Appends seps-* layouts to layouts-safe.json.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { basis } from "./bases.mjs";
import { buildSafeCodec } from "./e18-chroma-safe.mjs";
import { LAB, aggregate, fastScore, fmt, labPlanarToRgb, loadCorpus } from "./lib.mjs";
import { instantiate } from "./oracle.mjs";
import { trainDct } from "./rd.mjs";
const images = await loadCorpus();
const rows = await trainDct();
const file = join(LAB, "layouts-safe.json");
const out = JSON.parse(await readFile(file, "utf8"));
const r5 = (v) => Array.from(v, (x) => Math.round(x * 1e5) / 1e5);
const score = (layout, opts) => {
	const inst = instantiate(layout, opts);
	return aggregate(images.map((img) => { const r = inst.fit(img); return fastScore(img, labPlanarToRgb(r(img.w32, img.h32)), labPlanarToRgb(r(img.w64, img.h64))); }));
};
for (const B of [16, 20, 24, 28, 32, 40]) {
	const sep = (s) => (s.c === 0 ? s.u === 0 || s.v === 0 : s.u === 0 && s.v === 0);
	const codec = buildSafeCodec("dct", rows, B, { chromaDc: B <= 16 ? [2, 3] : [3, 3], p: 4, filter: sep });
	const layout = { kind: "dctg", bits: B, space: "oklab", portrait: "stretch", comps: codec.sel.map((s, i) => ({ ch: "Lab"[s.c], u: basis.list[s.d][0], v: basis.list[s.d][1], d: s.d, bits: codec.bits[i], levels: r5(codec.levels[i]) })), gain: { bits: 2, levels: r5(codec.gains), appliesTo: "levels of every component except (u,v)=(0,0)" } };
	out[`seps-${B}`] = layout;
	const desc = layout.comps.map((c) => `${c.ch}(${c.u},${c.v}):${c.bits}`).join(" ");
	console.log(`seps-${B} ideal            | ${fmt(score(layout))} | ${desc}`);
	for (const [x, y] of [[3, 4], [4, 5], [5, 6], [6, 8], [8, 10]]) console.log(`seps-${B} cross ${x}+${y} stops | ${fmt(score(layout, { cross: { x, y } }))}`);
}
await writeFile(file, JSON.stringify(out, null, 1));
