// Fuzz: does the prog stylesheet paint what the JS model predicts, for payloads of every length?
//   bun bench/lab/critic/fuzz-prog.mjs [variant] [--n 96]
// Reuses tclow's pixel comparison (random payloads rendered in Chromium at 192x128 / 128x192 vs model).
import { createRequire } from "node:module";
import { compare } from "../tclow/fuzz.mjs";
import { buildProg } from "./prog.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const args = process.argv.slice(2);
const variant = args.find((a) => !a.startsWith("--") && !/^\d+$/.test(a)) ?? "p16";
const n = args.includes("--n") ? Number(args[args.indexOf("--n") + 1]) : 96;
const P = await buildProg(variant);
let seed = 4242;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const rand53 = () => (BigInt(Math.floor(rnd() * 2 ** 26)) << 27n) | BigInt(Math.floor(rnd() * 2 ** 27));
const payloads = [0, P.total - 1];
// half: uniform over the whole range; half: uniform over a random prefix (short numbers = truncated streams)
while (payloads.length < n) {
	if (payloads.length % 2) payloads.push(Number(rand53() % BigInt(P.total)));
	else { const T = P.minDigits + Math.floor(rnd() * (P.D - P.minDigits + 1)); const d = P.digits[T - 1]; payloads.push(Number(rand53() % (BigInt(d.S) * BigInt(d.r)))); }
}
const sizes = payloads.map((_, i) => (i >= (n * 3) / 4 ? [128, 192] : [192, 128]));
const browser = await chromium.launch();
const codecLike = { css: P.css, wrap: (p) => ({ attrs: { [P.attr]: String(p) } }), render: P.render };
const r = await compare(browser, codecLike, payloads, sizes);
const lens = payloads.map((p) => String(p).length);
console.log(`prog ${variant}: ${n} payloads (lengths ${Math.min(...lens)}..${Math.max(...lens)} digits): max channel diff ${r.max.toFixed(1)}, mean ${r.mean.toFixed(3)}, pixels off by >4: ${(r.over4 * 100).toFixed(3)}% (worst payload ${r.worst})`);
await browser.close();
