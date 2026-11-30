// Probe 02: layout robustness. The same payload at many widths / DPRs / zoom levels / font settings, for
//   L1: font-size = 100cqw / W / adv (fractional font size, as in the wildcards prototype)
//   L2: fixed integer font size (cell = 16px), wrapped at integer advances, then scale: 100cqw / (W*adv px)
// Every render is clipped exactly to the box, resampled to 48 px on the long side (interior samples) and compared with the DPR1 384px
// render of the same layout. Output: mean/max abs channel difference (0..255).
import { readFileSync } from "node:fs";
import { make, KEY, ATTR } from "../wildcards/fontvq.mjs";
import { CORPUS } from "../wildcards/sandbox.mjs";
import { chromium, fontForBook, fontUrl, sharp } from "./lib.mjs";

const cases = [];
for (const [N, img, bookN] of [[24, "kodim23", 24], [96, "kodim04", 96], [192, "kodim23", 96], [150, "p-wide-1", 96]]) {
	const m = make({ N, bw: 3, bh: 2, sigma: 0.5, book: `book-3x2-N${bookN}-s0.5.json` });
	const meta = await sharp(`${CORPUS}/${img}.jpg`).metadata();
	const [[name, text]] = Object.entries((await m.encode(`${CORPUS}/${img}.jpg`)).attrs);
	const book = JSON.parse(readFileSync(new URL(`../wildcards/book-3x2-N${bookN}-s0.5.json`, import.meta.url), "utf8"));
	cases.push({ N, img, name, text, W: Number(Object.entries(ATTR).find(([, v]) => v === name)[0]), aspect: meta.width / meta.height, url: fontUrl(fontForBook(book, 3, 2)) });
}
const bw = 3, bh = 2, adv = bw / bh, S = 0.5;
const layouts = {
	L1: (c) => `@font-face{font-family:q;src:url(${c.url})}
.w{container-type:inline-size;overflow:hidden;position:absolute}
.w::before{content:attr(l);position:absolute;inset:0;width:calc((${c.W} + .5)*${adv}em);font:calc(100cqw/${c.W}/${adv})/1 q;white-space:pre-wrap;line-break:anywhere;filter:blur(${S / bh}em) ${KEY}}`,
	L2: (c) => `@font-face{font-family:q;src:url(${c.url})}
.w{container-type:inline-size;overflow:hidden;position:absolute}
.w::before{content:attr(l);position:absolute;left:0;top:0;width:${(c.W + 0.5) * adv * 32}px;font:32px/1 q;white-space:pre-wrap;line-break:anywhere;transform-origin:0 0;scale:calc(100cqw/${c.W * adv * 32}px);filter:blur(${S * 16}px) ${KEY}}`,
};
async function shot(browser, c, layout, { width, dpr = 1, zoom = 1, left = 0, top = 0 }) {
	const height = Math.round(width / c.aspect);
	const page = await browser.newPage({ viewport: { width: Math.ceil(width * zoom) + 20, height: Math.ceil(height * zoom) + 20 }, deviceScaleFactor: dpr });
	await page.setContent(`<style>html,body{margin:0;background:#fff}html{zoom:${zoom}}${layouts[layout](c)}</style><div class="w" l="${c.text}" style="left:${left}px;top:${top}px;width:${width}px;height:${height}px"></div>`);
	await page.evaluate(() => document.fonts.ready);
	const png = await page.screenshot({ type: "png", clip: { x: left * zoom, y: top * zoom, width: width * zoom, height: height * zoom } });
	await page.close();
	const long = 48;
	const w = c.aspect >= 1 ? long : Math.round(long * c.aspect), h = c.aspect >= 1 ? Math.round(long / c.aspect) : long;
	const raw = await sharp(png).removeAlpha().resize(w, h, { fit: "fill", kernel: "cubic" }).raw().toBuffer();
	return { raw, w, h };
}
// interior only: the outermost sample row/column mixes with the page background at fractional device pixel edges
const diff = (A, B) => { let s = 0, m = 0, n = 0; for (let y = 1; y < A.h - 1; y++) for (let x = 1; x < A.w - 1; x++) for (let ch = 0; ch < 3; ch++) { const i = (y * A.w + x) * 3 + ch; const d = Math.abs(A.raw[i] - B.raw[i]); s += d; n++; if (d > m) m = d; } return `${(s / n).toFixed(2)}/${m}`; };
const configs = [
	["97", { width: 97 }], ["213", { width: 213 }], ["640", { width: 640 }], ["1280", { width: 1280 }], ["dpr2", { width: 384, dpr: 2 }], ["dpr1.1", { width: 384, dpr: 1.1 }],
	["zoom1.1", { width: 384, zoom: 1.1 }], ["97@dpr1.1", { width: 97, dpr: 1.1 }], ["384@+.4px", { width: 384, left: 3.4, top: 2.6 }], ["213@dpr1.5", { width: 213, dpr: 1.5 }],
];
const refs = {};
for (const [flagLabel, args] of [["default", []], ["min font size 12px (--blink-settings)", ["--blink-settings=minimumFontSize=12,minimumLogicalFontSize=12"]], ["min font size 24px", ["--blink-settings=minimumFontSize=24,minimumLogicalFontSize=24"]], ["--force-device-scale-factor=1.25", ["--force-device-scale-factor=1.25"]]]) {
	const browser = await chromium.launch({ args });
	console.log(`\n== ${flagLabel}\n${"".padEnd(26)}${configs.map(([l]) => l.padEnd(11)).join("")}`);
	for (const layout of Object.keys(layouts)) {
		for (const c of cases) {
			const key = `${layout}-${c.N}-${c.img}`;
			if (!refs[key]) refs[key] = await shot(browser, c, layout, { width: 384 });
			const out = [];
			for (const [, cfg] of configs) out.push(diff(await shot(browser, c, layout, cfg), refs[key]).padEnd(11));
			console.log(`${`${layout} N${c.N} ${c.img} W=${c.W}`.padEnd(26)}${out.join("")}`);
		}
	}
	if (flagLabel === "default") for (const c of cases) console.log(`  L1 vs L2 at 384 (N${c.N} ${c.img}): ${diff(refs[`L1-${c.N}-${c.img}`], refs[`L2-${c.N}-${c.img}`])}`);
	await browser.close();
}
