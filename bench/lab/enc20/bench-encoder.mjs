// Encoder speed: milliseconds per image after the 64px downscale (pure JS part only), per option set.
// Usage: bun bench/lab/enc20/bench-encoder.mjs [node|bun runs this file directly]
import { loadCorpus } from "../../lib/harness.mjs";
import { createEncoder } from "./encoder.mjs";
import { loadSmall } from "./exp.mjs";

const images = await loadCorpus();
const smalls = [];
for (const image of images) smalls.push(await loadSmall(image.path));
const sets = {
	"recommended (stage 1 + cast refine)": {},
	"stage 1 only": { refine: 0 },
	"stage 1 only, 24x16 grid": { refine: 0, gridW: 24, gridH: 16 },
	"stage 1 only, 12x8 grid": { refine: 0, gridW: 12, gridH: 8 },
	"refine 16": { refine: 16 },
};
for (const [name, options] of Object.entries(sets)) {
	let t = performance.now();
	const encoder = createEncoder(options);
	const s0 = smalls[0];
	encoder.encode(s0.data, s0.width, s0.height, s0.channels);
	const first = performance.now() - t;
	for (let warm = 0; warm < 2; warm++) for (const s of smalls) encoder.encode(s.data, s.width, s.height, s.channels);
	const times = [];
	for (let rep = 0; rep < 10; rep++) {
		for (const s of smalls) {
			t = performance.now();
			encoder.encode(s.data, s.width, s.height, s.channels);
			times.push(performance.now() - t);
		}
	}
	times.sort((a, b) => a - b);
	const mean = times.reduce((a, b) => a + b, 0) / times.length;
	console.log(`${name.padEnd(38)} mean ${mean.toFixed(2)} ms  median ${times[times.length >> 1].toFixed(2)}  p95 ${times[Math.floor(times.length * 0.95)].toFixed(2)}  max ${times[times.length - 1].toFixed(2)}  | first call incl. table build ${first.toFixed(1)} ms`);
}
// Transparent images take the weighted path (per-image sums).
{
	const encoder = createEncoder();
	const s = smalls[3];
	const data = Buffer.from(s.data);
	for (let i = 3; i < data.length; i += 4) if ((i >> 2) % s.width < s.width / 3) data[i] = 0;
	encoder.encode(data, s.width, s.height, 4);
	const t = performance.now();
	for (let rep = 0; rep < 50; rep++) encoder.encode(data, s.width, s.height, 4);
	console.log(`image with transparency (weighted path)   mean ${((performance.now() - t) / 50).toFixed(2)} ms`);
}
