// e01: decoder-size levers at equal characters. For a block shape and N: per-tier codebook vs a universal one
// (pooled N), codebook size K, shared palette size P. Reports model dE on the corpus and font / css sizes.
import { brotliCompressSync } from "node:zlib";
import { evalBook, paletteBook, trainBook } from "./codec.mjs";
import { ALPHABET, b64, fontForBook, toWoff2 } from "./lib.mjs";
const [shape = "3x2", Nlist = "24,96", what = "all"] = process.argv.slice(2);
const [bw, bh] = shape.split("x").map(Number);
const Ns = Nlist.split(",").map(Number);
const sizes = (pb) => { const ttf = fontForBook(pb.book, bw, bh, { palette: pb.palette, chars: ALPHABET }); const w = toWoff2(ttf); const css = `@font-face{font-family:q;src:url(data:font/woff2;base64,${b64(w)})}`; return `ttf ${ttf.length} woff2 ${w.length} css-br ${brotliCompressSync(Buffer.from(css)).length}`; };
const UNI = [6, 12, 24, 48, 96, 192];
for (const N of Ns) {
	const per = await trainBook({ bw, bh, Ns: [N] });
	const uni = await trainBook({ bw, bh, Ns: UNI });
	const a = await evalBook(per, { bw, bh, N });
	const b = await evalBook(uni, { bw, bh, N });
	console.log(`${shape} N${N}: per-tier book dE ${a.dE.toFixed(3)} (${a.chars.toFixed(1)} chars) | universal book dE ${b.dE.toFixed(3)} | ${sizes(paletteBook(uni, 0))}`);
	if (what === "all") {
		for (const P of [256, 128, 64, 32, 16]) { const pb = paletteBook(uni, P); const r = await evalBook(pb.book8, { bw, bh, N }); console.log(`   universal K90 palette P=${P}: dE ${r.dE.toFixed(3)} | ${sizes(pb)}`); }
		for (const K of [64, 48, 32]) { const bk = await trainBook({ bw, bh, Ns: UNI, K }); const pb = paletteBook(bk, 128); const r = await evalBook(pb.book8, { bw, bh, N }); console.log(`   universal K=${K} P=128: dE ${r.dE.toFixed(3)} (bits/char ${Math.log2(K).toFixed(2)}) | ${sizes(pb)}`); }
	}
}
