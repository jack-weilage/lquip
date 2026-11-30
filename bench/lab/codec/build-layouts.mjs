// Freezes the recommended codecs into layouts.json: for every budget, the component list, bits per
// component and exact reconstruction levels (trained on the held-out picsum set only).
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { basis } from "./bases.mjs";
import { LAB, fitAll, gridSet, labModel, lloyd, loadTrain } from "./lib.mjs";
import { buildCodec, buildGainCodec, trainDct } from "./rd.mjs";

const rows = await trainDct();
const train = await loadTrain("train", { limit: 500 });
const r5 = (v) => Array.from(v, (x) => Math.round(x * 1e5) / 1e5);
const out = {};
const BUDGETS = [16, 20, 24, 32, 40, 48, 64, 80, 96, 128];

for (const B of BUDGETS) {
	for (const kind of ["pca", "dct"]) {
		const pack = (codec) => ({
			kind,
			bits: B,
			space: "oklab",
			portrait: "stretch (same basis for every aspect ratio; x = left→right, y = top→bottom in [0,1])",
			comps: codec.sel.map((s, i) => ({
				ch: "Lab"[s.c],
				...(kind === "dct" ? { u: basis.list[s.d][0], v: basis.list[s.d][1], d: s.d } : { k: s.k }),
				bits: codec.bits[i],
				levels: r5(codec.levels[i]),
			})),
			...(codec.gains ? { gain: { bits: codec.gainBits, levels: r5(codec.gains), appliesTo: "levels of every component except k=0 / (u,v)=(0,0)" } } : {}),
		});
		out[`${kind}-${B}`] = pack(buildCodec(kind, rows, B, { chromaWeight: 2 }));
		out[`${kind}g-${B}`] = pack(buildGainCodec(kind, rows, B, { gainBits: 2, chromaWeight: 2 }));
	}
}
// node grids: L grid + chroma grid, pooled Lloyd tables per channel
const GRIDS = { 20: [3, 2, 3, 1, 1, 1, 1], 32: [3, 3, 3, 1, 1, 2, 3], 48: [4, 3, 3, 1, 1, 6, 6], 64: [5, 4, 3, 1, 1, 2, 2], 96: [6, 4, 3, 2, 2, 3, 3], 128: [7, 5, 3, 2, 2, 3, 3] };
for (const [B, [lx, ly, bl, cx, cy, ba, bb]] of Object.entries(GRIDS)) {
	const model = labModel("g", gridSet(lx, ly, "lin"), gridSet(cx, cy, "lin"));
	const tc = fitAll(model, train, { fit: "ls", res: 32 });
	const groups = [[lx * ly, bl], [cx * cy, ba], [cx * cy, bb]];
	const levels = [];
	let o = 0;
	for (const [count, bits] of groups) {
		const samples = [];
		for (const c of tc) for (let k = o; k < o + count; k++) samples.push(c[k]);
		levels.push(r5(lloyd(samples, 1 << bits)));
		o += count;
	}
	out[`grid-${B}`] = { kind: "grid", bits: lx * ly * bl + cx * cy * (ba + bb), L: [lx, ly], C: [cx, cy], nodeBits: { L: bl, a: ba, b: bb }, levels: { L: levels[0], a: levels[1], b: levels[2] }, kernel: "bilinear, cell-centred nodes, clamped edges", portrait: "transpose grid" };
}
// endpoint + weight codecs
const BC = { 20: [3, 2, 1, [3, 2, 2]], 32: [4, 3, 1, [4, 3, 3]], 48: [4, 3, 2, [5, 3, 4]], 64: [5, 4, 2, [5, 3, 4]], 96: [6, 6, 2, [5, 3, 4]], 128: [8, 6, 2, [6, 5, 5]] };
for (const [B, [nx, ny, wBits, eBits]] of Object.entries(BC)) out[`bc-${B}`] = { kind: "bc", bits: nx * ny * wBits + 2 * (eBits[0] + eBits[1] + eBits[2]), nx, ny, wBits, eBits, ranges: { L: [0.1, 0.98], a: [-0.11, 0.13], b: [-0.13, 0.15] }, portrait: "transpose grid" };

await writeFile(join(LAB, "layouts.json"), JSON.stringify(out, null, 1));
for (const [key, l] of Object.entries(out)) {
	if (l.comps) console.log(key.padEnd(10), `K=${l.comps.length}`, ["L", "a", "b"].map((c) => `${c}[${l.comps.filter((x) => x.ch === c).map((x) => x.bits).join("")}]`).join(" "), l.gain ? `gain ${l.gain.levels.join(",")}` : "");
	else console.log(key.padEnd(10), l.bits, "bits");
}
