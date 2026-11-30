// object-fit: cover — what happens to a placeholder when the <img> box has another aspect ratio than the image?
//   bun bench/lab/critic/cover.mjs [--box 1] [--payloads lab-critic-prog-p16-l00]
// Every corpus image is shown in a box of the given aspect ratio (w/h) with object-fit:cover. The loaded image would
// be centre-cropped; a background placeholder is stretched to the box instead. Scores (harness metrics, against the
// cover-cropped source) for:  stretched = the decoder as it is;  cover = the cover-aware decoder with --box set;
// and, as a sanity check, cover-aware decoder without --box (must equal stretched), plus the model pixel check.
import { mkdirSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { loadCorpus, score } from "../../lib/harness.mjs";
import { buildProg } from "./prog.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const box = Number(opt("box", "1"));
const payloadId = opt("payloads", "lab-critic-prog-p16-l00");
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

const images = await loadCorpus();
const payloads = Object.fromEntries(JSON.parse(readFileSync(join(HERE, "..", "..", "out", payloadId, "results.json"), "utf8")).perImage.map((p) => [p.name, p.payload]));
const plain = await buildProg("p16");
const aware = await buildProg("p16", { cover: true });
const BW = box >= 1 ? 384 : Math.round(384 * box);
const BH = box >= 1 ? Math.round(384 / box) : 384;
const CELL = 400, COLS = 8;
const dir = join(HERE, "cache", `cover-src-${box}`);
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

async function shoot(browser, css, withBox) {
	const page = await browser.newPage({ viewport: { width: COLS * CELL, height: Math.ceil(images.length / COLS) * CELL }, deviceScaleFactor: 1 });
	const cells = images.map((im, i) => `<img ${payloads[im.name]} width="${im.width}" height="${im.height}" src="${GIF}" style="position:absolute;left:${(i % COLS) * CELL}px;top:${Math.floor(i / COLS) * CELL}px;width:${BW}px;height:${BH}px;object-fit:cover;${withBox ? `--box:${BW / BH}` : ""}">`).join("");
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${css}</style>${cells}`);
	const shot = await page.screenshot({ type: "png" });
	await page.close();
	return Promise.all(images.map((_, i) => sharp(shot).extract({ left: (i % COLS) * CELL, top: Math.floor(i / COLS) * CELL, width: BW, height: BH }).png().toBuffer()));
}
const browser = await chromium.launch();
const sets = { "stretched (decoder as is)": await shoot(browser, plain.css, false), "cover-aware, --box unset": await shoot(browser, aware.css, false), "cover-aware, --box set": await shoot(browser, aware.css, true) };
await browser.close();

// cover-cropped sources
const crops = [];
for (const im of images) {
	const r = im.width / im.height;
	const cw = r > box ? Math.round(im.height * box) : im.width;
	const ch = r > box ? im.height : Math.round(im.width / box);
	const file = join(dir, `${im.name}.png`);
	if (!existsSync(file)) await sharp(im.path).extract({ left: Math.floor((im.width - cw) / 2), top: Math.floor((im.height - ch) / 2), width: cw, height: ch }).png().toFile(file);
	crops.push({ path: file, width: cw, height: ch, crop: Math.max(r / box, box / r) });
}
console.log(`box aspect ${box} (${BW}x${BH}); ${images.length} corpus images, mean crop factor ${(crops.reduce((a, c) => a + c.crop, 0) / crops.length).toFixed(2)}; payloads of ${payloadId}`);
for (const [name, renders] of Object.entries(sets)) {
	const acc = { dE: 0, ssim: 0, psnr: 0, dEBlur: 0 };
	for (let i = 0; i < images.length; i++) { const s = await score(crops[i], renders[i]); for (const k of Object.keys(acc)) acc[k] += s[k] / images.length; }
	console.log(`${name.padEnd(28)} dE ${acc.dE.toFixed(2)}  ssim ${acc.ssim.toFixed(3)}  psnr ${acc.psnr.toFixed(2)}  dEBlur ${acc.dEBlur.toFixed(2)}`);
}
// pixel check of the cover-aware decoder against the model: model rendered on the virtual canvas, centre-cropped
let max = 0, sum = 0, n = 0;
for (let i = 0; i < images.length; i++) {
	const im = images[i];
	const r = im.width / im.height;
	const kx = aware.coverScale(Math.max(1, r / (BW / BH)), aware.tile[0]), ky = aware.coverScale(Math.max(1, (BW / BH) / r), aware.tile[1]);
	const vw = Math.round(BW * kx), vh = Math.round(BH * ky);
	const model = aware.render(Number(payloads[im.name].match(/"(\d+)"/)[1]), vw, vh);
	const got = await sharp(sets["cover-aware, --box set"][i]).removeAlpha().raw().toBuffer();
	const ox = Math.round((vw - BW) / 2), oy = Math.round((vh - BH) / 2);
	for (let y = 2; y < BH - 2; y++) for (let x = 2; x < BW - 2; x++) for (let c = 0; c < 3; c++) {
		const d = Math.abs(got[(y * BW + x) * 3 + c] - model[((y + oy) * vw + x + ox) * 3 + c] * 255);
		sum += d; n++; if (d > max) max = d;
	}
}
console.log(`cover-aware decoder vs model (virtual canvas, centre crop): mean channel diff ${(sum / n).toFixed(3)}, max ${max.toFixed(1)} of 255`);
