// e07: does weighting chroma in the codebook k-means (cw) help? mix@0.85 book, model dE (init ls) + mean chroma error.
import { evalBook, paletteBook, trainBook } from "./codec.mjs";
const UNI = [6, 12, 24, 48, 96, 192];
for (const cw of process.argv.slice(2).map(Number)) {
	const pb = paletteBook(await trainBook({ bw: 3, bh: 2, Ns: UNI, sigma: 0.85, mode: "mix", cw }), 64);
	const out = [];
	for (const N of [12, 24, 48, 96]) { const r = await evalBook(pb.book8, { bw: 3, bh: 2, N, sigma: 0.85, initMode: "ls" }); out.push(`N${N}: ${r.dE.toFixed(3)}`); }
	const sat = pb.palette.map((c) => Math.max(...c) - Math.min(...c)).sort((a, b) => b - a);
	console.log(`chroma weight ${cw}: ${out.join(" | ")} | palette max-min spread: top5 ${sat.slice(0, 5).join(",")} median ${sat[32]}`);
}
