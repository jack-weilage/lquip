// e05: one codebook for every tier and several render sigmas? Books: means@0.5, mix@S (LS cells for N<=48, cell means
// for N>=96), ls@S; each evaluated in the model at render sigma 0.7 / 0.85 / 1.0 with both ICM initialisations.
import { evalBook, paletteBook, trainBook } from "./codec.mjs";
const UNI = [6, 12, 24, 48, 96, 192];
const S = Number(process.argv[2] ?? 0.85);
const Ns = (process.argv[3] ?? "12,24,96,192").split(",").map(Number);
const books = { "means@0.5": await trainBook({ bw: 3, bh: 2, Ns: UNI, sigma: 0.5 }), [`mix@${S}`]: await trainBook({ bw: 3, bh: 2, Ns: UNI, sigma: S, mode: "mix" }), [`ls@${S}`]: await trainBook({ bw: 3, bh: 2, Ns: UNI, sigma: S, mode: "ls" }) };
for (const [label, bk] of Object.entries(books)) {
	const pb = paletteBook(bk, 64);
	for (const rs of [0.7, 0.85, 1.0]) {
		const out = [];
		for (const N of Ns) { const a = await evalBook(pb.book8, { bw: 3, bh: 2, N, sigma: rs }); const b = await evalBook(pb.book8, { bw: 3, bh: 2, N, sigma: rs, initMode: "ls" }); out.push(`N${N}: ${a.dE.toFixed(3)} / ${b.dE.toFixed(3)}`); }
		console.log(`book ${label} rendered at sigma ${rs} (init means / init ls): ${out.join(" | ")}`);
	}
}
