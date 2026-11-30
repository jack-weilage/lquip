// Probe 02b: the shipped decoder CSS (methods.mjs) at arbitrary sizes. Same payload rendered at 97..1280 px wide,
// DPR 1/1.1/1.5/2, CSS zoom, fractional offsets, min-font-size 24 and --force-device-scale-factor=1.25; each render
// is resampled to 48 px (interior samples) and compared with the 384 px DPR 1 render: mean/max abs channel diff.
// Also checks the bottom rows: mean abs diff of the last 6% of the height (clipped / missing last row would show).
import { CORPUS } from "../wildcards/sandbox.mjs";
import { NAMES } from "./fontvq2.mjs";
import { methodFor } from "./methods.mjs";
import { chromium, sharp } from "./lib.mjs";
const spec = JSON.parse(process.argv[2] ?? '{"shape":"3x2","renderSigma":0.85}');
const cases = [];
for (const [N, img] of [[4, "kodim23"], [24, "kodim23"], [96, "kodim04"], [192, "kodim23"], [192, "p-wide-1"], [48, "p-portrait-1"], [96, "p-square-1"]]) {
	const m = await methodFor({ ...spec, N });
	const meta = await sharp(`${CORPUS}/${img}.jpg`).metadata();
	const [[name, text]] = Object.entries((await m.encode(`${CORPUS}/${img}.jpg`)).attrs);
	cases.push({ N, img, name, text, W: NAMES.indexOf(name) + 1, aspect: meta.width / meta.height, css: m.css });
}
async function shot(browser, c, { width, dpr = 1, zoom = 1, left = 0, top = 0, aspect = c.aspect }) {
	const height = Math.round(width / aspect);
	const page = await browser.newPage({ viewport: { width: Math.ceil(width * zoom) + 20, height: Math.ceil(height * zoom) + 20 }, deviceScaleFactor: dpr });
	await page.setContent(`<style>html,body{margin:0;background:#fff}html{zoom:${zoom}}${c.css}</style><div ${c.name}="${c.text}" style="position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px"></div>`);
	await page.evaluate(() => document.fonts.ready);
	const png = await page.screenshot({ type: "png", clip: { x: left * zoom, y: top * zoom, width: width * zoom, height: height * zoom } });
	await page.close();
	const long = 48;
	const w = aspect >= 1 ? long : Math.round(long * aspect), h = aspect >= 1 ? Math.round(long / aspect) : long;
	return { raw: await sharp(png).removeAlpha().resize(w, h, { fit: "fill", kernel: "cubic" }).raw().toBuffer(), w, h };
}
const diff = (A, B, y0 = 1) => { let s = 0, m = 0, n = 0; for (let y = y0; y < A.h - 1; y++) for (let x = 1; x < A.w - 1; x++) for (let ch = 0; ch < 3; ch++) { const i = (y * A.w + x) * 3 + ch; const d = Math.abs(A.raw[i] - B.raw[i]); s += d; n++; if (d > m) m = d; } return [s / n, m]; };
const configs = [["97", { width: 97 }], ["213", { width: 213 }], ["640", { width: 640 }], ["1280", { width: 1280 }], ["dpr2", { width: 384, dpr: 2 }], ["dpr1.1", { width: 384, dpr: 1.1 }], ["zoom1.1", { width: 384, zoom: 1.1 }], ["97@dpr1.1", { width: 97, dpr: 1.1 }], ["384+.4px", { width: 384, left: 3.4, top: 2.6 }], ["213@dpr1.5", { width: 213, dpr: 1.5 }]];
const refs = {};
let worstMean = 0, worstMax = 0, worstBottom = 0;
for (const [flagLabel, args] of [["default", []], ["min font size 24px", ["--blink-settings=minimumFontSize=24,minimumLogicalFontSize=24"]], ["--force-device-scale-factor=1.25", ["--force-device-scale-factor=1.25"]]]) {
	const browser = await chromium.launch({ args });
	console.log(`\n== ${flagLabel}: mean/max abs diff vs 384px DPR1 (48px grid)\n${"".padEnd(26)}${configs.map(([l]) => l.padEnd(11)).join("")}`);
	for (const c of cases) {
		const key = `${c.N}-${c.img}`;
		refs[key] ??= await shot(browser, c, { width: 384 });
		const out = [];
		for (const [label, cfg] of configs) {
			const s = await shot(browser, c, cfg);
			const [mean, max] = diff(s, refs[key]);
			const [bm] = diff(s, refs[key], Math.floor(s.h * 0.94) - 1);
			if (!label.startsWith("97")) { worstMean = Math.max(worstMean, mean); worstMax = Math.max(worstMax, max); }
			worstBottom = Math.max(worstBottom, bm);
			out.push(`${mean.toFixed(2)}/${max}`.padEnd(11));
		}
		console.log(`${`N${c.N} ${c.img} W=${c.W}`.padEnd(26)}${out.join("")}`);
	}
	await browser.close();
}
console.log(`\nworst over all >=213px configs: mean ${worstMean.toFixed(2)}, max ${worstMax}; worst bottom-strip mean (all configs) ${worstBottom.toFixed(2)}`);
