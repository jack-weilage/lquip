// Check 4: the decoder around a real image.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium, items, esc, OUT, sharp, raw, diff } from "./lib.mjs";
mkdirSync(`${OUT}/c4`, { recursive: true });
const n24 = await items("lab-font2-n24", "corpus");
const t = n24.items.find((i) => i.name === "kodim23");
const jpg = readFileSync(t.path);
// transparent PNG: same picture with a transparent disc and 50% alpha band
const { data, info } = await sharp(t.path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) { const i = (y * info.width + x) * 4; if (Math.hypot(x - info.width / 2, y - info.height / 2) < 90) data[i + 3] = 0; else if (y > info.height - 80) data[i + 3] = 128; }
const png = await sharp(data, { raw: info }).png().toBuffer();
const TAGS = ":is(div,picture,a)";
const DEC = n24.css.replaceAll("div:is(", `${TAGS}:is(`).replace(/div\[([a-z])\]\{--w:(\d+)\}div\[\1\]::before/g, `${TAGS}[$1]{--w:$2}${TAGS}[$1]::before`);
const IMG_RULE = `${TAGS}[${t.attr}]>img{display:block;width:100%;height:auto}`;
const BASE = "html,body{margin:0;background:#fff}body{font:16px/1.5 sans-serif;padding:10px}";
const browser = await chromium.launch();
async function load(html, { stall = false, w = 900, h = 700, dpr = 1, wait = 0 } = {}) {
	const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
	await page.route("http://localhost/**", (r) => { const p = new URL(r.request().url()).pathname; if (p === "/p") return r.fulfill({ contentType: "text/html", body: html }); if (p === "/a.jpg") return stall ? undefined : r.fulfill({ contentType: "image/jpeg", body: jpg }); if (p === "/a.png") return r.fulfill({ contentType: "image/png", body: png }); return r.fulfill({ status: 404, body: "nope" }); });
	await page.goto("http://localhost/p", { waitUntil: stall ? "domcontentloaded" : "load" });
	await page.evaluate(() => document.fonts.ready);
	if (!stall) await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
	await page.waitForTimeout(150 + wait);
	return page;
}
const doc = (css, body) => `<!doctype html><html><head><meta charset=utf-8><style>${BASE}${css}</style></head><body>${body}</body></html>`;
const attr = `${t.attr}="${esc(t.text)}"`;
const img = (extra = "", src = "/a.jpg") => `<img src="${src}" width="${t.w}" height="${t.h}" alt="A parrot" ${extra}>`;
const out = [];
const log = (s) => { console.log(s); out.push(s); };
// A. pixel identity after load
log("A. loaded opaque image: decoder page vs the same page without the decoder rules (wrapper block + img rule kept)");
for (const tag of ["picture", "div", "a"]) for (const dpr of [1, 2]) {
	const body = `<p>before</p><${tag} ${tag === "a" ? 'href="#x" ' : ""}${attr} style="width:400px">${img()}</${tag}><p>after</p>`;
	const p1 = await load(doc(DEC + IMG_RULE, body), { dpr }), p0 = await load(doc(`${TAGS}[${t.attr}]{display:block}` + IMG_RULE, body), { dpr }), pPlain = await load(doc("", body), { dpr });
	const [s1, s0, sp] = [await p1.screenshot(), await p0.screenshot(), await pPlain.screenshot()];
	const rect = (p) => p.evaluate(() => { const r = document.querySelector("img").getBoundingClientRect(); const a = document.querySelectorAll("p")[1].getBoundingClientRect(); return `img ${r.x},${r.y} ${r.width}x${r.height.toFixed(2)} after.y ${a.y.toFixed(2)}`; });
	log(`  <${tag}> dpr ${dpr}: vs same-structure page ${JSON.stringify(diff(await raw(s1), await raw(s0)))} | vs plain markup with no CSS at all ${JSON.stringify(diff(await raw(s1), await raw(sp)))} | decoder: ${await rect(p1)} | plain: ${await rect(pPlain)}`);
	await p1.close(); await p0.close(); await pPlain.close();
}
// B. before load (stalled image): placeholder present and box correct?
{
	const body = `<picture ${attr} style="width:400px">${img()}</picture><div id=ref ${attr} style="width:400px;aspect-ratio:${t.w}/${t.h};margin-top:20px"></div>`;
	const p = await load(doc(DEC + IMG_RULE, body), { stall: true });
	const boxes = await p.evaluate(() => [document.querySelector("picture"), document.querySelector("#ref")].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
	const s = await p.screenshot();
	const b = boxes.map((b) => ({ x: b.x, y: b.y, w: Math.floor(b.w), h: Math.floor(Math.min(boxes[0].h, boxes[1].h)) }));
	log(`B. image stalled: picture box ${boxes[0].w}x${boxes[0].h.toFixed(2)}, placeholder vs an empty div of the right aspect: ${JSON.stringify(diff(await raw(s, b[0]), await raw(s, b[1])))}`);
	await p.close();
}
// C. transparent PNG
{
	const body = `<picture ${attr} style="width:400px">${img("", "/a.png")}</picture>`;
	const p1 = await load(doc(DEC + IMG_RULE, body)), p0 = await load(doc(`${TAGS}[${t.attr}]{display:block}` + IMG_RULE, body));
	const s1 = await p1.screenshot({ clip: { x: 10, y: 10, width: 400, height: 266 } }), s0 = await p0.screenshot({ clip: { x: 10, y: 10, width: 400, height: 266 } });
	writeFileSync(`${OUT}/c4/transparent-with-decoder.png`, s1); writeFileSync(`${OUT}/c4/transparent-without.png`, s0);
	log(`C. transparent PNG after load, decoder vs none: ${JSON.stringify(diff(await raw(s1), await raw(s0)))} (the placeholder stays visible through every transparent or translucent pixel)`);
	await p1.close(); await p0.close();
}
// D. object-fit: cover in a square wrapper
{
	const css = DEC + `${TAGS}[${t.attr}]>img{display:block;width:100%;height:100%;object-fit:cover}`;
	const body = `<picture ${attr} style="width:300px;height:300px">${img()}</picture>`;
	const pStall = await load(doc(css, body), { stall: true }), pDone = await load(doc(css, body));
	const clip = { x: 10, y: 10, width: 300, height: 300 };
	const sS = await pStall.screenshot({ clip }), sD = await pDone.screenshot({ clip });
	writeFileSync(`${OUT}/c4/cover-placeholder.png`, sS); writeFileSync(`${OUT}/c4/cover-loaded.png`, sD);
	// compare at 16x16 (blur away detail), and count uncovered (white) area in the placeholder state
	const small = async (b) => ({ data: await sharp(b).removeAlpha().resize(16, 16, { fit: "fill" }).raw().toBuffer(), w: 16, h: 16 });
	const r = await raw(sS); let white = 0; for (let i = 0; i < r.data.length; i += 3) if (r.data[i] > 250 && r.data[i + 1] > 250 && r.data[i + 2] > 250) white++;
	// reference: correctly sized wrapper (aspect of the image)
	const body2 = `<picture ${attr} style="width:300px">${img()}</picture>`;
	const q1 = await load(doc(DEC + IMG_RULE, body2), { stall: true }), q2 = await load(doc(DEC + IMG_RULE, body2));
	const clip2 = { x: 10, y: 10, width: 300, height: 199 };
	const d2 = diff(await small(await q1.screenshot({ clip: clip2 })), await small(await q2.screenshot({ clip: clip2 })));
	log(`D. object-fit:cover in a 300x300 wrapper: placeholder vs loaded image at 16x16: ${JSON.stringify(diff(await small(sS), await small(sD)))}; uncovered (white) share of the box while loading: ${(100 * white / (r.w * r.h)).toFixed(1)}% | reference, wrapper with the image's own aspect: ${JSON.stringify(d2)}`);
	for (const p of [pStall, pDone, q1, q2]) await p.close();
}
// E. lazy loading
{
	const body = `<div style="height:2500px">spacer</div><picture ${attr} style="width:400px">${img('loading="lazy"')}</picture><p>after</p>`;
	const run = async (css) => { const p = await load(doc(css, body)); const before = await p.evaluate(() => ({ complete: document.querySelector("img").complete, nat: document.querySelector("img").naturalWidth, h: document.querySelector("picture").getBoundingClientRect().height })); await p.evaluate(() => document.querySelector("picture").scrollIntoView()); await p.waitForFunction(() => document.querySelector("img").naturalWidth > 0); await p.evaluate(() => document.querySelector("img").decode()); await p.waitForTimeout(200); const s = await p.screenshot(); await p.close(); return { before, s }; };
	const a = await run(DEC + IMG_RULE), b = await run(`${TAGS}[${t.attr}]{display:block}` + IMG_RULE);
	log(`E. loading=lazy below the fold: before scroll ${JSON.stringify(a.before)}; after scroll+load, decoder vs none: ${JSON.stringify(diff(await raw(a.s), await raw(b.s)))}`);
}
// F. failed image
{
	const body = `<picture ${attr} style="width:400px">${img("", "/missing.jpg")}</picture><p>after</p>`;
	const p1 = await load(doc(DEC + IMG_RULE, body)), p0 = await load(doc(`${TAGS}[${t.attr}]{display:block}` + IMG_RULE, body));
	const clip = { x: 0, y: 0, width: 450, height: 330 };
	const s1 = await p1.screenshot({ clip }), s0 = await p0.screenshot({ clip });
	writeFileSync(`${OUT}/c4/failed-with-decoder.png`, s1); writeFileSync(`${OUT}/c4/failed-without.png`, s0);
	const g = (p) => p.evaluate(() => { const r = document.querySelector("img").getBoundingClientRect(); const w = document.querySelector("picture").getBoundingClientRect(); return `img ${r.width}x${r.height.toFixed(1)} wrapper ${w.width}x${w.height.toFixed(1)}`; });
	log(`F. image 404: decoder ${await g(p1)} | none ${await g(p0)} | pixel diff ${JSON.stringify(diff(await raw(s1), await raw(s0)))} (placeholder stays forever under the alt text)`);
	await p1.close(); await p0.close();
}
// G. layout: bare img / plain wrapper / decoder wrapper
log("G. layout against the same markup without the decoder (img natural 512x341, attributes width/height set). Columns: img box, wrapper box, y of the next block");
const CTX = {
	"block flow, 800px column": (x) => `<div style="width:800px">${x}</div><p id=after>after</p>`,
	"block flow, 300px column, img{max-width:100%;height:auto}": (x) => `<div style="width:300px" class=mw>${x}</div><p id=after>after</p>`,
	"inside a paragraph of text": (x) => `<p style="width:800px">Some text before ${x} and some text after the image that continues.</p><p id=after>after</p>`,
	"inline-block parent (shrink-to-fit)": (x) => `<div style="display:inline-block;border:1px solid red">${x}</div><p id=after>after</p>`,
	"wrapper itself display:inline-block": (x) => `<div class=ib>${x}</div><p id=after>after</p>`,
	"float:left parent": (x) => `<div style="float:left;border:1px solid red">${x}</div><p id=after style="clear:both">after</p>`,
	"flex row item": (x) => `<div style="display:flex;width:800px">${x}<span>side</span></div><p id=after>after</p>`,
	"flex column, align-items:center": (x) => `<div style="display:flex;flex-direction:column;align-items:center;width:800px">${x}</div><p id=after>after</p>`,
	"grid, auto column": (x) => `<div style="display:grid;grid-template-columns:auto 1fr;width:800px">${x}<span>side</span></div><p id=after>after</p>`,
	"grid, 1fr 1fr": (x) => `<div style="display:grid;grid-template-columns:1fr 1fr;width:800px">${x}<span>side</span></div><p id=after>after</p>`,
	"table cell (auto layout)": (x) => `<table><tr><td>${x}</td><td>side</td></tr></table><p id=after>after</p>`,
	"position:absolute parent": (x) => `<div style="position:relative;height:400px"><div style="position:absolute;left:0;top:0">${x}</div></div><p id=after>after</p>`,
	"width:fit-content parent": (x) => `<div style="width:fit-content;border:1px solid red">${x}</div><p id=after>after</p>`,
	"vertical-rl ancestor": (x) => `<div style="writing-mode:vertical-rl;height:400px;width:800px">${x}</div><p id=after>after</p>`,
	"<figure> with figcaption, text-align:center": (x) => `<figure style="width:800px;text-align:center;margin:0">${x}<figcaption>caption</figcaption></figure><p id=after>after</p>`,
};
const VAR = {
	"bare img": { css: ".mw img{max-width:100%;height:auto}", html: img() },
	"plain <picture>": { css: ".mw img{max-width:100%;height:auto}.ib>picture{display:inline-block}", html: `<picture>${img()}</picture>` },
	"decoder <picture>": { css: DEC + IMG_RULE + ".ib>picture{display:inline-block}", html: `<picture ${attr}>${img()}</picture>` },
};
const table = [];
for (const [cname, wrap] of Object.entries(CTX)) {
	const row = { ctx: cname };
	for (const [vname, v] of Object.entries(VAR)) {
		const p = await load(doc(v.css, wrap(v.html)), { w: 1000, h: 800 });
		row[vname] = await p.evaluate(() => { const f = (e) => { if (!e) return "-"; const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.x)},${Math.round(r.y)}`; }; return `img ${f(document.querySelector("img"))} wrap ${f(document.querySelector("picture"))} next.y ${Math.round(document.querySelector("#after").getBoundingClientRect().y)}`; });
		await p.close();
	}
	table.push(row);
	log(`  ${cname}\n     bare img          : ${row["bare img"]}\n     plain <picture>   : ${row["plain <picture>"]}\n     decoder <picture> : ${row["decoder <picture>"]}`);
}
writeFileSync(`${OUT}/c4-image.txt`, out.join("\n"));
await browser.close();
