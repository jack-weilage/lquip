// Probe 12: decoder size vs grid size, unrolled vs @function-compact, with pixel-identity check on random payloads.
import { createRequire } from "node:module";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { shoot, diff } from "./ident.mjs";
import { compact, unrolled, pack, wordNames } from "./gridgen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
let seed = 7; const rnd = (n) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 * n) | 0;
const sz = (css) => { const b = Buffer.from(css); return `${String(b.length).padStart(6)} / ${String(gzipSync(b, { level: 9 }).length).padStart(5)} / ${String(brotliCompressSync(b).length).padStart(5)}`; };
console.log("grid   profile  cells | unrolled raw/gz/br      | compact raw/gz/br       | identical? (24 random payloads @192x128)");
for (const profile of ["shipped", "cone"]) for (const [W, H] of [[3, 2], [4, 3], [6, 4], [8, 6], [12, 8]]) {
	const payloads = Array.from({ length: 24 }, () => pack(Array.from({ length: W * H }, () => ({ l: rnd(16), a: rnd(8), b: rnd(8) }))));
	const carrier = (ws) => `style="${ws.map((w, k) => `--${wordNames[k]}:${w}`).join(";")};WH"`;
	const U = unrolled(W, H, { profile }), C = compact(W, H, { profile });
	const t0 = performance.now();
	const a = await shoot(browser, U, payloads, { w: 192, h: 128, cols: 6, carrier });
	const t1 = performance.now();
	const b = await shoot(browser, C, payloads, { w: 192, h: 128, cols: 6, carrier });
	const t2 = performance.now();
	const d = diff(a, b);
	console.log(`${(W + "x" + H).padEnd(6)} ${profile.padEnd(8)} ${String(W * H).padStart(4)}  | ${sz(U)} | ${sz(C)} | diff ${d.px}/${d.total} max ${d.max}  (render ms: unrolled ${(t1 - t0) | 0}, compact ${(t2 - t1) | 0})`);
}
await browser.close();
