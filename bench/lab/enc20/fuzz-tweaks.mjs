// Fuzz: tweaked decoder CSS (tweakCss) in Chromium vs the JS model, per tweak family.
// Reports per-pixel max and 8x8 block-averaged max / mean channel error (dither averages out).
// Usage: bun bench/lab/enc20/fuzz-tweaks.mjs [n=512]
import { chromium, samplePayloads, shoot, tile } from "./chrome.mjs";
import { masks, render } from "./model.mjs";
import { PROFILES, tweak, tweakCss } from "./tweaks.mjs";

const n = Number(process.argv[2] ?? 512);
const specs = {
	"shipped constants via tweakCss": {},
	"greys 25,50,62,75": { greys: [0.25, 0.5, 0.625, 0.75] },
	"gauss r1.25": { stops: PROFILES.gauss, radius: 1.25 },
	"cone r1": { stops: PROFILES.cone },
	"ab step .045": { abStep: 0.045 },
	"L .25-.85": { L: [0.25, 0.85] },
	"combo ab.045 + gauss r1.25 + L.25-.85": { abStep: 0.045, stops: PROFILES.gauss, radius: 1.25, L: [0.25, 0.85] },
	"normal shipped d±.25": { mode: "normal", deltas: [-0.25, -0.08, 0.08, 0.25] },
};
const browser = await chromium.launch();
const [w, h, B] = [120, 80, 8];
for (const [name, spec] of Object.entries(specs)) {
	const cfg = tweak(spec);
	const values = samplePayloads(n, 11);
	const shot = await shoot(browser, tweakCss(cfg), values.map((v) => `style="--lqip:${v - 2 ** 19}"`), { w, h });
	const lm = masks(w, h, cfg);
	let max1 = 0, maxB = 0, sumB = 0, count = 0;
	for (let k = 0; k < values.length; k++) {
		const got = tile(shot, k);
		const want = render(values[k] - 2 ** 19, w, h, cfg, lm);
		for (let i = 0; i < got.length; i++) max1 = Math.max(max1, Math.abs(got[i] - want[i] * 255));
		for (let by = 0; by < h; by += B) for (let bx = 0; bx < w; bx += B) for (let c = 0; c < 3; c++) {
			let d = 0;
			for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) d += got[(y * w + x) * 3 + c] - want[(y * w + x) * 3 + c] * 255;
			d = Math.abs(d / (B * B));
			sumB += d; count++;
			if (d > maxB) maxB = d;
		}
	}
	console.log(`${name.padEnd(40)} per-pixel max ${max1.toFixed(1)}  8x8-block max ${maxB.toFixed(2)} mean ${(sumB / count).toFixed(3)}  console errors ${shot.errors.length}`);
}
await browser.close();
