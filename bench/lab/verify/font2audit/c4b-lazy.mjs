// Check 4E redo: loading=lazy far below the fold (20000 px), so the image is really deferred.
import { readFileSync } from "node:fs";
import { chromium, items, esc, raw, diff } from "./lib.mjs";
const n24 = await items("lab-font2-n24", "corpus"); const t = n24.items.find((i) => i.name === "kodim23"); const jpg = readFileSync(t.path);
const TAGS = ":is(div,picture,a)";
const DEC = n24.css.replaceAll("div:is(", `${TAGS}:is(`).replace(/div\[([a-z])\]\{--w:(\d+)\}div\[\1\]::before/g, `${TAGS}[$1]{--w:$2}${TAGS}[$1]::before`);
const IMG_RULE = `${TAGS}[${t.attr}]>img{display:block;width:100%;height:auto}`;
const body = `<div style="height:20000px">spacer</div><picture ${t.attr}="${esc(t.text)}" style="width:400px"><source srcset="/a.jpg" type="image/jpeg"><img src="/a.jpg" width="${t.w}" height="${t.h}" loading="lazy" alt=""></picture><p>after</p>`;
const b = await chromium.launch();
async function run(css) {
	const p = await b.newPage({ viewport: { width: 900, height: 700 } }); let reqs = 0;
	await p.route("http://localhost/**", (r) => { const u = new URL(r.request().url()).pathname; if (u === "/p") return r.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset=utf-8><style>html,body{margin:0;background:#fff}${css}</style>${body}` }); reqs++; return r.fulfill({ contentType: "image/jpeg", body: jpg }); });
	await p.goto("http://localhost/p"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
	const before = await p.evaluate(() => ({ complete: document.querySelector("img").complete, natural: document.querySelector("img").naturalWidth, box: document.querySelector("picture").getBoundingClientRect().height }));
	const reqBefore = reqs;
	await p.evaluate(() => document.querySelector("picture").scrollIntoView());
	await p.waitForFunction(() => document.querySelector("img").naturalWidth > 0); await p.evaluate(() => document.querySelector("img").decode()); await p.waitForTimeout(300);
	const s = await p.screenshot(); await p.close(); return { before, reqBefore, s };
}
const a = await run(DEC + IMG_RULE), c = await run(`${TAGS}[${t.attr}]{display:block}` + IMG_RULE);
console.log(`E. loading=lazy with <source>, 20000px below the fold: before scroll ${JSON.stringify(a.before)} image requests ${a.reqBefore}; after scroll + load, decoder vs none: ${JSON.stringify(diff(await raw(a.s), await raw(c.s)))}`);
await b.close();
