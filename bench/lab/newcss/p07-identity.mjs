// Probe 7: final identity check of every decoder variant against the shipped CSS on 2048 payloads (all 256 base colours included).
import { compare } from "./ident.mjs";
import * as d from "./decoders.mjs";
import { brotliCompressSync, gzipSync } from "node:zlib";
const attr = { carrier: (v) => `q="${v}"` };
const cands = { minified: d.minified, fnPlain: d.fnPlain, fnSafe: d.fnSafe, fnGolf: d.fnGolf, fnExact: d.fnExact, fnExactConic: d.fnExactConic, fnAttr: { css: d.fnAttr, opts: attr }, fnExactAttr: { css: d.fnExactAttr, opts: attr }, fnExactPow: d.fnExactPow, fnExactPowAttr: { css: d.fnExactPowAttr, opts: attr }, fnPortable: d.fnPortable,
	"fnPortable w/o @function (simulated: fn decl made unparseable)": d.fnPortable.replace(";background:--g(", ";background:nope(") };
const n = Number(process.argv[2] ?? 2048);
await compare(d.shipped, cands, { n, w: 120, h: 80, cols: 32 });
console.log("\nsizes (raw / gzip-9 / brotli-11):");
for (const [k, v] of Object.entries({ shipped: d.shipped, ...cands })) {
	const css = typeof v === "string" ? v : v.css; const b = Buffer.from(css);
	console.log(`${k.padEnd(14)} ${String(b.length).padStart(5)} / ${String(gzipSync(b, { level: 9 }).length).padStart(4)} / ${String(brotliCompressSync(b).length).padStart(4)}`);
}
