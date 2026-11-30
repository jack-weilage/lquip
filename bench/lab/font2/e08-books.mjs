// e08: final book selection with chroma-weighted k-means. usage: node e08-books.mjs <mode> <trainSigma> <cw> <P> <N list>
import { evalBook, paletteBook, trainBook } from "./codec.mjs";
const [mode, ts, cw, P, Nlist] = process.argv.slice(2);
const pb = paletteBook(await trainBook({ bw: 3, bh: 2, Ns: [6, 12, 24, 48, 96, 192], sigma: Number(ts), mode, cw: Number(cw) }), Number(P));
const out = [];
for (const N of Nlist.split(",").map(Number)) { const r = await evalBook(pb.book8, { bw: 3, bh: 2, N, sigma: 0.85, initMode: "ls" }); out.push(`N${N}: ${r.dE.toFixed(3)}`); }
console.log(`${mode}@${ts} cw${cw} P${P} rendered at 0.85: ${out.join(" | ")}`);
