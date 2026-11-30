// What can the content of the l attribute do? Function carrier: [l]{background:attr(l type(*))} (the attribute is
// the declaration value). Sorted carrier: [l]{background:--d(attr(l type(*)))} (the attribute is one argument).
//   bun bench/lab/verify/tchigh-report/inject.mjs
// For each attribute value: computed background-image (truncated), the colour painted at the element centre with the
// filter off, and every network request the page attempted (all requests are intercepted and aborted; nothing leaves
// the machine).
import { createRequire } from "node:module";
import sharp from "sharp";
import { configs } from "../../tchigh/configs.mjs";
import { build } from "../../tchigh/gen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const extra = `@function --other(--x:0){result:linear-gradient(rgb(0 0 255),rgb(0 0 255))}:root{--secret:rgb(1 2 3)}`;
for (const name of ["f199-n12x8", "pcm126-n8x6-q4", "s149-n12x8", "s96-n8x6"]) {
	const codec = await build(configs[name]);
	const fn = codec.cfg.carrier === "fn";
	const W = codec.wordInfo.length;
	const good = codec.wrap(codec.fields.map((f) => f.m >> 1)).attrs.l;
	const words = good.replace(/^--q\(|\)$/g, "");
	const cases = [
		["valid payload", good],
		["empty", ""],
		["text", "hello"],
		["a colour", "red"],
		["a gradient", "linear-gradient(rgb(255 0 0),rgb(255 0 0))"],
		["url()", "url(https://probe.invalid/a.png)"],
		["quoted url()", "url('https://probe.invalid/b.png')"],
		["image-set()", "image-set('https://probe.invalid/c.png' 1x)"],
		["image()", "image('https://probe.invalid/d.png')"],
		["payload then url layer", `${good},url(https://probe.invalid/e.png)`],
		["other page @function", "--other()"],
		["strip function directly", "--c(0)"],
		["var() of a page property", "linear-gradient(var(--secret),var(--secret))"],
		["unbalanced", "--q(1,2"],
		["closing then more", "1,2),url(https://probe.invalid/f.png"],
		["semicolon", "red;position:fixed"],
		["!important", "red !important"],
		["nested attr()", "attr(alt type(*))"],
		["fewer words", fn ? `--q(${words.split(",").slice(0, W - 1).join(",")})` : words.split(",").slice(0, W - 1).join(",")],
		["one more argument", fn ? `--q(${words},7)` : `${words},7`],
		["100 more arguments", fn ? `--q(${words},${Array(100).fill(1).join(",")})` : `${words},${Array(100).fill(1).join(",")}`],
		["negative / fractional words", fn ? `--q(${words.split(",").map((w, i) => (i ? `${w}.5` : `-${w}`)).join(",")})` : words.split(",").map((w, i) => (i ? `${w}.5` : `-${w}`)).join(",")],
		["words of 1e30", fn ? `--q(${words.split(",").map(() => "1e30").join(",")})` : words.split(",").map((_, i) => `${i + 1}e30`).join(",")],
		["calc() in a word", fn ? `--q(${words.split(",").map((w) => `calc(${w} + 0)`).join(",")})` : words.split(",").map((w) => `calc(${w} + 0)`).join(",")],
		["self reference", fn ? "--q(--q(1,2,3,4))" : "--d(1,2,3)"],
	];
	const page = await browser.newPage({ viewport: { width: 1000, height: 40 * cases.length + 10 }, deviceScaleFactor: 1 });
	const requests = [];
	await page.route("**/*", (route) => { requests.push(route.request().url()); route.abort(); });
	const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}img{position:absolute;left:0;width:60px;height:36px}</style><style>${codec.css}${extra}[l]{filter:none!important}</style>${cases.map(([, v], i) => `<img alt="rgb(0 255 0)" l="${esc(v)}" style="top:${i * 40}px" src="${GIF}">`).join("")}`);
	await page.waitForTimeout(300);
	const computed = await page.evaluate(() => [...document.querySelectorAll("img")].map((el) => { const cs = getComputedStyle(el); return { img: cs.backgroundImage, col: cs.backgroundColor, pos: cs.position }; }));
	const shot = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	console.log(`\n${name} (${fn ? "function carrier: background:attr(l type(*))" : `sorted carrier: background:--d(attr(l type(*))), ${W} words`})`);
	cases.forEach(([label, v], i) => {
		const o = (i * 40 + 18) * shot.info.width * 3 + 30 * 3;
		const px = `${shot.data[o]},${shot.data[o + 1]},${shot.data[o + 2]}`;
		const c = computed[i];
		const layers = c.img === "none" ? "none" : `${c.img.slice(0, 46)}${c.img.length > 46 ? `… (${c.img.length} chars)` : ""}`;
		console.log(`  ${label.padEnd(28)} l="${v.length > 40 ? `${v.slice(0, 37)}…` : v}"`.padEnd(76) + ` paints ${px === "255,255,255" ? "nothing" : `rgb(${px})`}; background-image ${layers}; background-color ${c.col}${c.pos !== "absolute" ? ` position ${c.pos}` : ""}`);
	});
	console.log(`  network requests attempted by the page: ${requests.length ? requests.join(" ") : "none"}`);
}
await browser.close();
