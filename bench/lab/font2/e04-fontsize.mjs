// e04: where do the font bytes go? Per-table raw size and standalone brotli size, for the universal 3x2 K90 P64 font,
// plus container comparisons for the whole stylesheet.
import { brotliCompressSync, gzipSync } from "node:zlib";
import { bookFor } from "./methods.mjs";
import { decoderCss } from "./fontvq2.mjs";
import { b64, fontForBook, toWoff2 } from "./lib.mjs";
const spec = JSON.parse(process.argv[2] ?? '{"shape":"3x2"}');
const b = await bookFor(spec);
const ttf = fontForBook(b.book, b.bw, b.bh, { palette: b.palette });
const n = ttf.readUInt16BE(4);
const rows = [];
for (let i = 0; i < n; i++) { const r = 12 + i * 16; const tag = ttf.toString("latin1", r, r + 4); const off = ttf.readUInt32BE(r + 8), len = ttf.readUInt32BE(r + 12); rows.push(`${tag} ${len}/${brotliCompressSync(ttf.subarray(off, off + len)).length}`); }
const w = toWoff2(ttf);
console.log(`${JSON.stringify(spec)}: ttf ${ttf.length} B, woff2 ${w.length} B | tables raw/brotli: ${rows.join("  ")}`);
const br = (s) => brotliCompressSync(Buffer.from(s)).length, gz = (s) => gzipSync(Buffer.from(s), { level: 9 }).length;
const cssW = decoderCss({ url: `data:font/woff2;base64,${b64(w)}`, bw: b.bw, bh: b.bh, sigma: 0.5 });
const cssT = decoderCss({ url: `data:font/ttf;base64,${b64(ttf)}`, bw: b.bw, bh: b.bh, sigma: 0.5 });
const rules = decoderCss({ url: "X", bw: b.bw, bh: b.bh, sigma: 0.5 });
console.log(`stylesheet with woff2: ${cssW.length} raw / ${gz(cssW)} gzip / ${br(cssW)} br | with ttf: ${cssT.length} raw / ${gz(cssT)} gzip / ${br(cssT)} br | rules only (no font): ${rules.length} raw / ${br(rules)} br`);
