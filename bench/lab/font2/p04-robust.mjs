// Probe 04: robustness of the hardened L2 decoder in a real page.
//  1 hostile inherited styles / rtl / text autosizing   2 accessibility tree, find-in-page, selection, innerText
//  3 <picture> wrapper: placeholder before load, covered after load, inline-img gap, transparent PNG, broken image
//  4 attribute round trip for the alphabet (quoted and unquoted)
import { readFileSync } from "node:fs";
import { CORPUS } from "../wildcards/sandbox.mjs";
import { methodFor } from "./methods.mjs";
import { ALPHABET, chromium, sharp } from "./lib.mjs";

const SPEC = { shape: "3x2", sigma: 0.85, mode: "mix", cw: 3, init: "ls", N: 48 };
const m = await methodFor(SPEC);
// the decoder is scoped to one wrapper tag; the page here uses div, picture and a wrappers
m.css = [m.css, (await methodFor({ ...SPEC, tag: "picture" })).css, (await methodFor({ ...SPEC, tag: "a" })).css].join("\n");
const src = `${CORPUS}/kodim23.jpg`;
const ONLY = process.argv[2];
const [[name, text]] = Object.entries((await m.encode(src)).attrs);
const base = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#fff}${m.css}</style>`;
const diff = async (a, b) => { const A = await sharp(a).removeAlpha().raw().toBuffer(), B = await sharp(b).removeAlpha().raw().toBuffer(); let s = 0, mx = 0; for (let i = 0; i < A.length; i++) { const d = Math.abs(A[i] - B[i]); s += d; if (d > mx) mx = d; } return `mean ${(s / A.length).toFixed(2)} max ${mx}`; };
const clip = { x: 0, y: 0, width: 384, height: 256 };
async function render(browser, html, opts = {}) {
	const page = await browser.newPage({ viewport: { width: 500, height: 400 }, deviceScaleFactor: 1, ...opts });
	await page.setContent(html);
	await page.evaluate(() => document.fonts.ready);
	const png = await page.screenshot({ type: "png", clip });
	return { page, png };
}
let browser = await chromium.launch();
const clean = await render(browser, `${base}<div style="width:384px"><div ${name}="${text}" style="height:256px"></div></div>`);
await clean.page.close();

console.log("== 1. hostile inherited styles (diff vs clean render)");
const hostile = "text-transform:uppercase;letter-spacing:3px;word-spacing:9px;text-align:center;text-indent:2em;color:rgba(255,0,0,.3);text-shadow:2px 2px 2px #000;font-style:italic;font-weight:900;font-variant:small-caps;line-height:3;white-space:nowrap;word-break:keep-all;text-decoration:underline;-webkit-text-stroke:2px red;font-stretch:condensed;font-kerning:none;hyphens:auto;tab-size:2;font-feature-settings:'smcp';text-rendering:optimizeSpeed;font-size-adjust:.7;visibility:visible;cursor:wait;quotes:'x' 'y';font-synthesis:none;text-wrap:balance;overflow-wrap:normal;text-align-last:right;text-underline-offset:5px;font-variant-ligatures:none;font-optical-sizing:none;letter-spacing:.3em";
for (const [label, wrapStyle, attrs] of [["inherited text styles", hostile, ""], ["writing-mode:vertical-rl", "writing-mode:vertical-rl", ""], ["dir=rtl", "", "dir=rtl"], ["text-orientation+rtl css", "direction:rtl;unicode-bidi:bidi-override", ""], ["zoom:1.5 ancestor (box 256px)", "zoom:1.5;width:256px!important", ""], ["hostile + rtl + wrapper writing-mode reset", hostile + ";direction:rtl", "data-wm"]]) {
	const r = await render(browser, `${base}<div style="width:384px;${wrapStyle}" ${attrs} lang="en"><div ${name}="${text}" style="height:${label.startsWith("zoom") ? 170.667 : 256}px;${label.includes("writing-mode reset") ? "writing-mode:horizontal-tb" : ""}"></div></div>`);
	console.log(`  ${label}: ${await diff(r.png, clean.png)}`);
	await r.page.close();
}
// same hostile styles WITHOUT all:initial, to show the reset is needed
{
	const r = await render(browser, `${base.replace("all:initial;", "")}<div style="width:384px;${hostile}" lang="en"><div ${name}="${text}" style="height:256px"></div></div>`);
	console.log(`  (control) inherited text styles without all:initial: ${await diff(r.png, clean.png)}`);
	await r.page.close();
}
await browser.close();
for (const [label, args] of [["text autosizing on + accessibility font scale 2 (mobile emulation)", ["--blink-settings=textAutosizingEnabled=true,accessibilityFontScaleFactor=2"]], ["minimum font size 24", ["--blink-settings=minimumFontSize=24,minimumLogicalFontSize=24"]], ["forced dark mode", ["--enable-features=WebContentsForceDark"]], ["forced colors (high contrast)", ["--force-high-contrast"]]]) {
	const b = await chromium.launch({ args });
	const r = await render(b, `${base}<meta name="viewport" content="width=device-width"><div style="width:384px"><div ${name}="${text}" style="height:256px"></div></div><p>Some ordinary text so that the autosizer has a cluster to work with. Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p>`, label.startsWith("text auto") ? { isMobile: true, hasTouch: true } : label.startsWith("forced colors") ? { forcedColors: "active" } : {});
	console.log(`  ${label}: ${await diff(r.png, clean.png)}`);
	await b.close();
}

if (ONLY === "1") process.exit(0);
browser = await chromium.launch();
console.log("== 2. accessibility / find / selection");
for (const [label, css] of [["with content:attr()/\"\" (shipped)", m.css], ["control: without the empty alt", m.css.replaceAll('/""}', "}")]]) {
	const page = await browser.newPage();
	await page.setContent(`<!doctype html><style>${css}</style><p>before</p><picture ${name}="${text}"><img alt="two parrots" width="768" height="512" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="></picture><p>after</p>`);
	await page.evaluate(() => document.fonts.ready);
	const cdp = await page.context().newCDPSession(page);
	const { nodes } = await cdp.send("Accessibility.getFullAXTree");
	const needle = text.slice(3, 9);
	const hits = nodes.filter((n) => JSON.stringify(n.name ?? "").includes(needle) || JSON.stringify(n.description ?? "").includes(needle));
	const roles = nodes.filter((n) => !n.ignored).map((n) => `${n.role?.value}:${(n.name?.value ?? "").slice(0, 14)}`).join(" | ");
	const res = await page.evaluate((needle) => { const found = window.find(needle); getSelection().removeAllRanges(); document.execCommand("selectAll"); return { found, sel: getSelection().toString(), inner: document.body.innerText, tc: document.querySelector("picture").textContent }; }, needle);
	console.log(`  ${label}: AX nodes containing payload: ${hits.length} ${hits.map((h) => h.role?.value + (h.ignored ? "(ignored)" : "")).join(",")} | window.find(payload): ${res.found} | selectAll text: ${JSON.stringify(res.sel.replace(/\s+/g, " "))} | innerText: ${JSON.stringify(res.inner.replace(/\s+/g, " "))} | picture.textContent: ${JSON.stringify(res.tc)}`);
	console.log(`     AX tree (non-ignored): ${roles}`);
	await page.close();
}

console.log("== 3. <picture> wrapper, image load");
const jpg = readFileSync(src);
const png1 = await sharp({ create: { width: 768, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: await sharp({ create: { width: 300, height: 300, channels: 4, background: "#d00" } }).png().toBuffer(), left: 234, top: 106 }]).png().toBuffer();
async function pic(imgCss, body, file = jpg, type = "image/jpeg", hold = true) {
	const page = await browser.newPage({ viewport: { width: 500, height: 400 }, deviceScaleFactor: 1 });
	let release; const gate = new Promise((r) => { release = r; });
	await page.route("**/photo", async (route) => { if (hold) await gate; if (file) await route.fulfill({ body: file, contentType: type }); else await route.abort(); });
	await page.route("**/page.html", (route) => route.fulfill({ contentType: "text/html", body: `${base}<style>${imgCss}</style><div style="width:384px">${body}</div>` }));
	await page.goto("http://lqip.test/page.html", { waitUntil: "commit" });
	await page.evaluate(() => document.fonts.ready);
	await page.waitForTimeout(300);
	const before = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 384, height: 270 } });
	const box = await page.evaluate(() => { const r = document.querySelector("[data-w]").getBoundingClientRect(); return [r.width, r.height]; });
	release();
	await page.waitForTimeout(500);
	const after = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 384, height: 270 } });
	const boxAfter = await page.evaluate(() => { const r = document.querySelector("[data-w]").getBoundingClientRect(); return [r.width, r.height]; });
	await page.close();
	return { before, after, box, boxAfter };
}
const IMG = `<img src="photo" width="768" height="512" alt="parrots">`;
const plain = await pic("img{display:block;width:100%;height:auto}", `<picture data-w>${IMG}</picture>`);
const refPh = await sharp(clean.png).extend({ bottom: 14, background: "#fff" }).png().toBuffer();
for (const [label, imgCss, body] of [
	["picture + img{display:block;width:100%;height:auto}", "img{display:block;width:100%;height:auto}", `<picture data-w ${name}="${text}">${IMG}</picture>`],
	["picture + img{width:100%;height:auto} (inline img)", "img{width:100%;height:auto}", `<picture data-w ${name}="${text}">${IMG}</picture>`],
	["div wrapper", "img{display:block;width:100%;height:auto}", `<div data-w ${name}="${text}">${IMG}</div>`],
	["a wrapper (link)", "img{display:block;width:100%;height:auto}", `<a href="#" data-w ${name}="${text}">${IMG}</a>`],
	["picture with <source>", "img{display:block;width:100%;height:auto}", `<picture data-w ${name}="${text}"><source srcset="photo" type="image/jpeg">${IMG}</picture>`],
	["loading=lazy img", "img{display:block;width:100%;height:auto}", `<picture data-w ${name}="${text}">${IMG.replace("<img", "<img loading=lazy")}</picture>`],
]) {
	const r = await pic(imgCss, body);
	console.log(`  ${label}: box before ${r.box.map((v) => +v.toFixed(1))} after ${r.boxAfter.map((v) => +v.toFixed(1))} | before vs bare placeholder: ${await diff(r.before, refPh)} | after vs plain <picture><img>: ${await diff(r.after, plain.after)}`);
}
{
	const r = await pic("img{display:block;width:100%;height:auto}", `<picture data-w ${name}="${text}">${IMG}</picture>`, png1, "image/png");
	const plainPng = await pic("img{display:block;width:100%;height:auto}", `<picture data-w>${IMG}</picture>`, png1, "image/png");
	console.log(`  transparent PNG: after vs plain: ${await diff(r.after, plainPng.after)} (placeholder shows through transparent pixels, like any background-based LQIP)`);
	const b = await pic("img{display:block;width:100%;height:auto}", `<picture data-w ${name}="${text}">${IMG}</picture>`, null);
	console.log(`  broken image: after vs bare placeholder ${await diff(b.after, refPh)} (alt text / broken icon drawn over the placeholder)`);
	const shrink = await pic("img{display:block}", `<picture data-w ${name}="${text}" style="display:inline-block">${IMG.replace('width="768" height="512"', 'width="300" height="200"')}</picture>`);
	console.log(`  shrink-to-fit wrapper (inline-block picture, img 300x200): box after ${shrink.boxAfter} (inline-size containment collapses a content-sized wrapper)`);
}

console.log("== 4. attribute round trip");
{
	const page = await browser.newPage();
	const all = ALPHABET.join("");
	const unq = ALPHABET.filter((c) => !"'=`".includes(c)).join("");
	await page.setContent(`<!doctype html><div id="a" a="${all}"></div><div id="b" a=${unq}></div><div id="c" a="${all.split("").reverse().join("")}${all}${all}"></div><div id=d a=${unq}/></div>`);
	const r = await page.evaluate(() => ["a", "b", "c", "d"].map((id) => document.getElementById(id).getAttribute("a")));
	console.log(`  quoted, all 90 chars: ${r[0] === all ? "identical" : "DIFFERENT"} | unquoted, 87 chars (no ' = \`): ${r[1] === unq ? "identical" : "DIFFERENT"} | reversed+doubled: ${r[2] === all.split("").reverse().join("") + all + all ? "identical" : "DIFFERENT"} | unquoted followed by "/>": ${JSON.stringify(r[3].slice(-3))}`);
	const pairs = [];
	for (const x of ALPHABET) for (const y of ALPHABET) pairs.push(x + y);
	const joined = pairs.join("");
	await page.setContent(`<!doctype html><div id="a" a="${joined}"></div>`);
	console.log(`  all 8100 ordered pairs in one quoted attribute: ${(await page.evaluate(() => document.getElementById("a").getAttribute("a"))) === joined ? "identical" : "DIFFERENT"}`);
	await page.close();
}
await browser.close();
