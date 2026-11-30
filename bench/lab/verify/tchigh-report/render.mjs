// Browser render against the JS model, on edge + random + recorded (corpus and holdout) payloads.
//   bun bench/lab/verify/tchigh-report/render.mjs [config ...]
// a) cells renderer with the blur filter switched off: the pixel at each cell centre must be
//    alpha * decoded colour + (1 - alpha) * white. Isolates unpack + dequantise + both transforms + oklab conversion.
// b) the full render (filter on / blobs) against codec.render(), using compare() of bench/lab/tchigh/fuzz.mjs.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import sharp from "sharp";
import { configs } from "../../tchigh/configs.mjs";
import { compare } from "../../tchigh/fuzz.mjs";
import { build } from "../../tchigh/gen.mjs";
import { oklabToSrgb } from "../../tchigh/lib.mjs";
import { edgePayloads, recordedPayloads } from "./exact.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const LISTED = ["s96-n8x6", "s103-n10x7", "s129-n10x7", "s149-n12x8", "s149-n12x8-blobs", "f199-n12x8", "f265-n12x8", "pcm126-n8x6-q4", "pcm170-n10x7-q4", "pcm211-n10x7-q6"];
const args = process.argv.slice(2);
const names = args.filter((a) => configs[a]).length ? args.filter((a) => configs[a]) : LISTED;
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const browser = await chromium.launch();
const report = {};
for (const name of names) {
	const codec = await build(configs[name]);
	const [nx, ny] = codec.cfg.nodes;
	const all = [...edgePayloads(codec, 100), ...recordedPayloads(codec, name)];
	const group = (p) => (p.label.includes(":") ? p.label.split(":")[0] : p.label === "random" ? "random" : "edge");
	const out = { nodes: null, full: {} };
	// ---- a) node colours ---------------------------------------------------------------------------
	if (codec.rnd.kind === "cells") {
		const W = nx * 16, H = ny * 16, cols = 8, cw = W + 8, ch = H + 8;
		const stats = {};
		const errors = [];
		for (let start = 0; start < all.length; start += 160) {
			const part = all.slice(start, start + 160);
			const page = await browser.newPage({ viewport: { width: cols * cw, height: Math.ceil(part.length / cols) * ch }, deviceScaleFactor: 1 });
			page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
			const html = part.map((p, i) => `<img l="${codec.wrap(p.idx).attrs.l}" style="position:absolute;left:${(i % cols) * cw}px;top:${Math.floor(i / cols) * ch}px;width:${W}px;height:${H}px" src="${GIF}">`).join("");
			await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${codec.css}[l]{filter:none!important}</style>${html}`);
			const shot = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
			await page.close();
			const rgb = new Float64Array(3);
			const a = codec.cfg.alpha;
			part.forEach((p, i) => {
				const ctl = codec.controls(p.idx);
				const s = (stats[group(p)] ??= { sum: 0, count: 0, max: 0, worst: "" });
				for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
					oklabToSrgb(ctl.L[j * nx + k], ctl.a[j * nx + k], ctl.b[j * nx + k], rgb, 0);
					const x = (i % cols) * cw + k * 16 + 8, y = Math.floor(i / cols) * ch + j * 16 + 8;
					for (let c = 0; c < 3; c++) {
						const d = Math.abs(shot.data[(y * shot.info.width + x) * 3 + c] - (a * rgb[c] * 255 + (1 - a) * 255));
						s.sum += d; s.count++;
						if (d > s.max) { s.max = d; s.worst = p.label; }
					}
				}
			});
		}
		out.nodes = Object.fromEntries(Object.entries(stats).map(([g, s]) => [g, { mean: s.sum / s.count, max: s.max, worst: s.worst, values: s.count }]));
		console.log(`${name.padEnd(18)} node colours (filter off): ${Object.entries(out.nodes).map(([g, s]) => `${g} mean ${s.mean.toFixed(3)} max ${s.max.toFixed(2)}${s.max > 1.5 ? ` (${s.worst})` : ""}`).join(" | ")}${errors.length ? ` ERRORS ${errors[0]}` : ""}`);
	}
	// ---- b) full render ----------------------------------------------------------------------------
	const edge = all.filter((p) => group(p) === "edge");
	const sets = { edge: [...edge.slice(0, 2 + 2 ** codec.wordInfo.length - 2), ...edge.filter((_, i) => i % 7 === 3).slice(0, 40)], random: all.filter((p) => group(p) === "random").slice(0, 64), corpus: all.filter((p) => group(p) === "corpus"), holdout: all.filter((p) => group(p) === "holdout") };
	for (const [g, list] of Object.entries(sets)) {
		if (!list.length) continue;
		const sizes = list.map((_, i) => (i % 4 === 3 ? [128, 192] : [192, 128]));
		const r = await compare(browser, codec, list.map((p) => p.idx), sizes, null);
		out.full[g] = { n: list.length, mean: r.mean, max: r.max, over4: r.over4, worst: list[r.worst]?.label, errors: r.errors.length };
	}
	console.log(`${name.padEnd(18)} full render vs model:      ${Object.entries(out.full).map(([g, s]) => `${g} x${s.n} mean ${s.mean.toFixed(3)} max ${s.max.toFixed(1)} >4: ${(s.over4 * 100).toFixed(3)}%`).join(" | ")}`);
	report[name] = out;
}
await browser.close();
writeFileSync(new URL("./render.json", import.meta.url), JSON.stringify(report, null, "\t"));
