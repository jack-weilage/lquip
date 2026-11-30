// Probe 02: does a hand-built COLRv0 font (data: URL in the stylesheet) render text as coloured cells in Chromium?
// Checks: OTS accepts the font, line-break:anywhere wraps every W glyphs, picture::before works, blur + alpha-key.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { ALPHABET, buildFont } from "./font.mjs";
const require = createRequire(import.meta.url);
const { withPage, close } = require("./lib.cjs");
const palette = ALPHABET.map((_, i) => [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256, 255]);
const glyphs = [{ advance: 1000 }, { advance: 0, rects: [[0, -1000, 2000, 1000]] }];
ALPHABET.forEach((char, i) => glyphs.push({ char, advance: 1000, layers: [{ glyph: 1, colour: i }] }));
const font = buildFont({ glyphs, palette });
writeFileSync(new URL("./out-probe-font.ttf", import.meta.url), font);
console.log("font bytes", font.length, "base64", Math.ceil(font.length / 3) * 4);
const url = `data:font/ttf;base64,${font.toString("base64")}`;
const text = ALPHABET.slice(0, 24).join("");
const css = `@font-face{font-family:lq;src:url(${url})}
.w{position:absolute;width:240px;height:160px;overflow:hidden;container-type:inline-size;background:#f0f}
.w::before{content:attr(l);position:absolute;inset:0;font:calc(100cqw/6)/1 lq;line-break:anywhere;white-space:pre-wrap;width:6.5em}
.blur::before{filter:blur(.5em)}
picture{display:block;position:absolute;left:0;top:400px;width:240px;height:160px;container-type:inline-size;overflow:hidden}
picture::before{content:attr(l);position:absolute;inset:0;font:calc(100cqw/6)/1 lq;line-break:anywhere;white-space:pre-wrap;width:6.5em}`;
const html = `<style>html,body{margin:0}${css}</style>
<div class=w l="${text}" style="left:0;top:0"></div>
<div class="w blur" l="${text}" style="left:260px;top:0"></div>
<picture l="${text}"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" style="width:240px;height:160px;display:block;position:relative"></picture>`;
const res = await withPage(html, async (page, errors) => {
	const png = await page.screenshot({ type: "png" });
	writeFileSync(new URL("./out-p02.png", import.meta.url), png);
	const fontsOk = await page.evaluate(() => [...document.fonts].map((f) => f.family + ":" + f.status));
	return { fontsOk, errors };
}, { width: 520, height: 580 });
console.log(res);
// sample pixel centres of the plain grid and compare to the palette
const sharp = (await import("sharp")).default;
const { data, info } = await sharp(new URL("./out-p02.png", import.meta.url).pathname).removeAlpha().raw().toBuffer({ resolveWithObject: true });
let ok = 0;
for (let i = 0; i < 24; i++) {
	const x = (i % 6) * 40 + 20, y = Math.floor(i / 6) * 40 + 20;
	for (const [ox, oy, tag] of [[0, 0, "div"], [0, 400, "picture"]]) {
		const p = [...data.subarray(((y + oy) * info.width + x + ox) * 3, ((y + oy) * info.width + x + ox) * 3 + 3)];
		if (p.every((v, k) => Math.abs(v - palette[i][k]) <= 1)) ok++; else console.log("mismatch", tag, i, p, palette[i]);
	}
}
console.log("matching cells", ok, "/ 48");
await close();
