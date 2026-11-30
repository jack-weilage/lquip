// CSS decoder vs JS model for chroma-lab configs (compare() is tclow's, imported read-only).
//   bun fuzz.mjs <config> [...] [--n 64] [--real]      configs from ./configs.mjs
import { createRequire } from "node:module";
import { compare } from "../../tclow/fuzz.mjs";
import { loadSet } from "./common.mjs";
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const args = process.argv.slice(2);
const n = args.includes("--n") ? Number(args[args.indexOf("--n") + 1]) : 64;
const browser = await chromium.launch();
let seed = 12345;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
for (const name of args.filter((a) => configs[a])) {
	const codec = await build(configs[name]);
	const payloads = [0, codec.total - 1];
	while (payloads.length < n) payloads.push(Number(((BigInt(Math.floor(rnd() * 2 ** 26)) << 27n) | BigInt(Math.floor(rnd() * 2 ** 27))) % BigInt(codec.total)));
	const sizes = payloads.map((_, i) => (i >= (n * 3) / 4 ? [128, 192] : [192, 128]));
	const r = await compare(browser, codec, payloads, sizes);
	let line = `${name.padEnd(18)} random x${n}: max channel diff ${r.max.toFixed(1)}, mean ${r.mean.toFixed(3)}, pixels off by >4: ${(r.over4 * 100).toFixed(3)}% (worst payload ${r.worst})`;
	if (args.includes("--real")) {
		const images = await loadSet("corpus");
		const real = images.map((img) => codec.encodeLab(img.lab32, img.w32, img.h32).payload);
		const rs = await compare(browser, codec, real, images.map((img) => (img.portrait ? [128, 192] : [192, 128])));
		line += ` | corpus payloads: max ${rs.max.toFixed(1)}, mean ${rs.mean.toFixed(3)}, >4: ${(rs.over4 * 100).toFixed(3)}%`;
	}
	console.log(line);
}
await browser.close();
