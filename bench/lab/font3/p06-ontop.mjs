// A loaded photograph on top of the placeholder: is the page pixel-identical to the same page without a decoder?
// The low-res variant makes the placeholder a compositor layer, which promotes the image above it to a layer too;
// a scaled image is then resampled differently.   bun bench/lab/font3/p06-ontop.mjs
import { readFileSync } from "node:fs";
import { chromium, sharp } from "../font2/lib.mjs";
import { lowresCss } from "./lowres.mjs";
const src = await import("../../methods/lab-font2-n4.mjs");
const url = src.css.match(/@font-face\{[^}]*src:url\(([^)]*)\)/)[1];
const pay = JSON.parse(readFileSync(new URL("../../out/lab-font2-n4/results.json", import.meta.url), "utf8")).perImage.filter((r) => /kodim(0[1235678]|1[1-6])/.test(r.name)).map((r) => r.payload).slice(0, 12);
const browser = await chromium.launch();
const img = process.env.SVG ? `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="rgb(40,120,90)"/><circle cx="150" cy="100" r="60" fill="rgb(230,200,40)"/></svg>')}` : `data:image/jpeg;base64,${readFileSync(new URL("../../images/corpus/kodim03.jpg", import.meta.url)).toString("base64")}`;
const page = (c, mode) => `<!doctype html><style>body{margin:0}.w{display:inline-block!important;width:${process.env.W ?? "300px"};vertical-align:top}.w img{display:block;width:100%;height:auto}${c}</style>${pay.map((p) => (mode === "low" ? `<div class=w><i ${p}></i><img src="${img}" width=300 height=200></div>` : mode === "old" ? `<div class=w ${p}><img src="${img}" width=300 height=200></div>` : `<div class=w><img src="${img}" width=300 height=200></div>`)).join("")}`;
async function shot(html) { const p = await browser.newPage({ viewport: { width: 1300, height: 700 } }); await p.setContent(html); await p.evaluate(() => document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 600)))); const { data, info } = await sharp(await p.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true }); await p.close(); return { data, w: info.width }; }
const none = await shot(page("", "none"));
for (const [label, css, mode] of [["low-res", lowresCss({ url, bw: 3, bh: 2, sigma: 0.85 }), "low"], ["study decoder", src.css, "old"], ["no decoder again", "", "none"]]) {
	const a = await shot(page(css, mode));
	let n = 0, max = 0, tot = 0; const where = [];
	for (let i = 0; i < a.data.length; i += 3) { const d = Math.max(Math.abs(a.data[i] - none.data[i]), Math.abs(a.data[i + 1] - none.data[i + 1]), Math.abs(a.data[i + 2] - none.data[i + 2])); tot += d; if (d) { n++; if (d > max) max = d; if (where.length < 6) where.push(`${(i / 3) % a.w},${Math.floor(i / 3 / a.w)}:${d}`); } }
	console.log(label.padEnd(18), "differing pixels", n, "of", a.data.length / 3, "mean", (tot / (a.data.length / 3)).toFixed(3), "max", max);
}
await browser.close();
