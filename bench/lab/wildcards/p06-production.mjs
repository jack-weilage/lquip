// Probe 06: the font carrier as a real LQIP: <picture l="..."><img></picture>, placeholder painted behind the img
// while it loads, covered once loaded; hardened CSS (transparent fallback text, empty alt for the generated content).
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { ATTR, KEY, fontForBook } from "./fontvq.mjs";
import { make } from "./fontvq.mjs";
import { CORPUS } from "./sandbox.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const opts = { N: 24, bw: 3, bh: 2, sigma: 0.5 };
const m = make(opts);
const src = `${CORPUS}/kodim23.jpg`;
const payload = (await m.encode(src)).attrs;
const [[name, text]] = Object.entries(payload);
const book8 = JSON.parse(readFileSync(new URL(`./book-3x2-N24-s0.5.json`, import.meta.url), "utf8"));
const font = fontForBook(book8, 3, 2).toString("base64");
const css = `@font-face{font-family:q;src:url(data:font/ttf;base64,${font})}
picture[${name}]{display:block;position:relative;container-type:inline-size;overflow:hidden;isolation:isolate}
picture[${name}]::before{content:attr(${name}) / "";--w:${Object.entries(ATTR).find(([, v]) => v === name)[0]};position:absolute;inset:0;z-index:-1;width:calc((var(--w) + .5)*1.5em);font:calc(100cqw/var(--w)/1.5)/1 q;white-space:pre-wrap;line-break:anywhere;user-select:none;filter:blur(.25em) ${KEY}}
img{display:block;width:100%;height:auto}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 300 }, deviceScaleFactor: 1 });
let release;
const gate = new Promise((r) => { release = r; });
await page.route("**/photo.jpg", async (route) => { await gate; await route.fulfill({ body: readFileSync(src), contentType: "image/jpg" }); });
await page.route("**/page.html", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><style>html,body{margin:0;background:#fff}${css}</style><div style="width:384px"><picture ${name}="${text}"><img src="photo.jpg" width="768" height="512" alt="parrots"></picture></div>` }));
await page.goto("http://lqip.test/page.html", { waitUntil: "commit" });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
const before = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 384, height: 256 } });
const boxBefore = await page.evaluate(() => { const r = document.querySelector("picture").getBoundingClientRect(); return [r.width, r.height]; });
release();
await page.waitForFunction(() => document.querySelector("img").complete && document.querySelector("img").naturalWidth > 0);
await page.waitForTimeout(200);
const after = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 384, height: 256 } });
const ax = await page.evaluate(() => document.querySelector("picture").innerText);
await browser.close();
writeFileSync(new URL("./out-p06-before.png", import.meta.url), before);
writeFileSync(new URL("./out-p06-after.png", import.meta.url), after);
const ref = await sharp(src).resize(384, 256, { fit: "fill" }).removeAlpha().raw().toBuffer();
const diff = async (png) => { const d = await sharp(png).removeAlpha().raw().toBuffer(); let s = 0; for (let i = 0; i < d.length; i++) s += Math.abs(d[i] - ref[i]); return (s / d.length).toFixed(2); };
console.log("payload", `${name}="${text}"`, "| picture box while loading", boxBefore, "| mean abs diff to source: before", await diff(before), "after", await diff(after), "| innerText:", JSON.stringify(ax));
