// e02: universal codebook per block shape / blur sigma / training mode; model dE on the corpus per tier.
// usage: node e02-shapes.mjs <shape> <sigma> <means|ls> [N list] [P] [lambda]
import { evalBook, paletteBook, trainBook } from "./codec.mjs";
const [shape = "3x2", sigmaArg = "0.5", mode = "means", Nlist = "4,6,12,24,48,96,192", Parg = "64", lam = "0.02"] = process.argv.slice(2);
const [bw, bh] = shape.split("x").map(Number);
const sigma = Number(sigmaArg), P = Number(Parg);
const UNI = [6, 12, 24, 48, 96, 192];
const t0 = performance.now();
const pb = paletteBook(await trainBook({ bw, bh, Ns: UNI, sigma, mode, lambda: Number(lam) }), P);
const out = [];
for (const N of Nlist.split(",").map(Number)) {
	const r = await evalBook(pb.book8, { bw, bh, N, sigma, initMode: mode });
	out.push(`N${N}: ${r.dE.toFixed(3)} (${r.chars.toFixed(1)}ch)`);
}
console.log(`${shape} sigma ${sigma} ${mode}${mode === "ls" ? lam : ""} P${P} | ${out.join(" | ")} | ${((performance.now() - t0) / 1000).toFixed(0)}s`);
