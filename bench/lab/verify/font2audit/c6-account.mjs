// Check 6: honest byte accounting.
import { brotliCompressSync, gzipSync, constants as Z } from "node:zlib";
import { writeFileSync } from "node:fs";
import { items, esc, OUT } from "./lib.mjs";
const br = (s) => brotliCompressSync(Buffer.from(s), { params: { [Z.BROTLI_PARAM_QUALITY]: 11 } }).length;
const gz = (s) => gzipSync(Buffer.from(s), { level: 9 }).length;
const tiers = ["n6", "n12", "n14", "n24", "n48", "n96"];
const all = {};
for (const corpus of ["corpus", "holdout"]) for (const t of tiers) all[`${t}/${corpus}`] = await items(`lab-font2-${t}`, corpus);
// 1. one font / one stylesheet for all tiers?
const cssSet = new Set(tiers.map((t) => all[`${t}/corpus`].css));
const css = all["n24/corpus"].css;
console.log(`distinct stylesheets across ${tiers.join(",")}: ${cssSet.size}`);
console.log(`stylesheet: raw ${Buffer.byteLength(css)} gzip-9 ${gz(css)} brotli-11 ${br(css)}`);
const font = css.match(/base64,([A-Za-z0-9+/=]+)/)[1];
console.log(`font: ${Buffer.from(font, "base64").length} B woff2, ${font.length} B base64; rules without font: raw ${Buffer.byteLength(css) - font.length} brotli ${br(css.replace(font, ""))}`);
// stylesheet covering several wrapper tags (div + picture + a), built by string substitution of the shipped rules
const multi = css.replaceAll("div:is(", ":is(div,picture,a):is(").replace(/div\[([a-z])\]\{--w:(\d+)\}div\[\1\]::before/g, ":is(div,picture,a)[$1]{--w:$2}:is(div,picture,a)[$1]::before");
console.log(`div+picture+a variant: raw ${Buffer.byteLength(multi)} gzip ${gz(multi)} brotli ${br(multi)}`);
const imgRule = `:is(div,picture,a):is([a],[b],[c],[d],[e],[f],[g],[h],[i],[j],[k],[l],[m],[n],[o],[p],[q],[r],[s],[t],[u],[v],[w],[x],[y],[z])>img{display:block;width:100%;height:auto}`;
console.log(`+ required img rule (${imgRule.length} B raw): raw ${Buffer.byteLength(multi + imgRule)} gzip ${gz(multi + imgRule)} brotli ${br(multi + imgRule)}`);
// data-* variant (valid HTML): attribute names data-a..data-z
const dataCss = css.replace(/\[([a-z])\]/g, "[data-$1]").replace(/attr\(([a-z])\)/g, "attr(data-$1)");
console.log(`data-* (valid HTML) variant: raw ${Buffer.byteLength(dataCss)} gzip ${gz(dataCss)} brotli ${br(dataCss)}; +5 B per image`);
// 2. per-image bytes
const ESC = {
	"harness (& \")": (s) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;"),
	"React/Vue SSR, lodash.escape (documented: & < > \" ' -> &#x27; / &#39;)": (s) => s.replace(/'/g, "&#x27;"),
	"Jinja2/Django/Rails/PHP/Twig (' -> &#39;)": (s) => s.replace(/'/g, "&#39;"),
	"Go html/template (' -> &#39;, + -> &#43;)": (s) => s.replace(/'/g, "&#39;").replace(/\+/g, "&#43;"),
	"Handlebars (' ` = -> &#x27; &#x60; &#x3D;)": (s) => s.replace(/['`=]/g, (c) => `&#x${c.charCodeAt(0).toString(16).toUpperCase()};`),
	"mustache.js (' ` = / -> 6 B each)": (s) => s.replace(/['`=/]/g, (c) => `&#x${c.charCodeAt(0).toString(16).toUpperCase()};`),
};
console.log("\nper-image bytes (attribute as the harness counts it: name=\"payload\", no leading space):");
const freq = {}; let totalChars = 0;
for (const k of Object.keys(all)) {
	const it = all[k].items;
	const row = [k.padEnd(12)];
	const base = it.map((i) => `${i.attr}="${i.text}"`.length);
	row.push(`harness ${(base.reduce((a, b) => a + b) / it.length).toFixed(1)}`);
	row.push(`+space ${(base.reduce((a, b) => a + b) / it.length + 1).toFixed(1)}`);
	for (const [name, fn] of Object.entries(ESC).slice(1)) row.push(`${name.split(" ")[0]} ${(it.map((i) => `${i.attr}="${fn(i.text)}"`.length).reduce((a, b) => a + b) / it.length).toFixed(1)}`);
	row.push(`max ${Math.max(...base)}`);
	row.push(`attrs ${[...new Set(it.map((i) => i.attr))].sort().join("")}`);
	console.log(row.join(" | "));
	for (const i of it) for (const ch of i.text) { freq[ch] = (freq[ch] ?? 0) + 1; totalChars++; }
}
const pct = (chs) => ((100 * [...chs].reduce((a, c) => a + (freq[c] ?? 0), 0)) / totalChars).toFixed(2);
console.log(`\nchar frequencies over all tiers and both sets (${totalChars} chars): ' ${pct("'")}%  + ${pct("+")}%  \` ${pct("`")}%  = ${pct("=")}%  / ${pct("/")}%  \\ ${pct("\\")}%  { ${pct("{")}%  } ${pct("}")}%  $ ${pct("$")}%  % ${pct("%")}%  # ${pct("#")}%  distinct chars used ${Object.keys(freq).length}`);
// hazardous sequences for hand-authored templates
const seqs = ["{{", "}}", "{%", "%}", "{#", "${", "<%", "#{", "\\", "//", "/*", "*/", "@{", "{", "}"];
let n = 0; const seqHits = Object.fromEntries(seqs.map((s) => [s, 0]));
for (const k of Object.keys(all)) for (const i of all[k].items) { n++; for (const s of seqs) if (i.text.includes(s)) seqHits[s]++; }
console.log(`payloads containing template-syntax sequences (of ${n}):`, JSON.stringify(seqHits));
// trailing/leading characters that matter: payload ending with backslash etc; payloads that are all one char
// 3. compressed cost in a page of 50: delta against the same page without the attribute
for (const t of ["n12", "n24", "n96"]) for (const corpus of ["holdout"]) {
	const it = all[`${t}/${corpus}`].items;
	const mk = (f) => `<!doctype html><html><head><meta charset="utf-8"><title>Gallery</title><link rel="stylesheet" href="/s.css"></head><body><main>${it.map((i, k) => f(i, k)).join("\n")}</main></body></html>`;
	const img = (i, k) => `<img src="/img/${i.name}.jpg" alt="Photo ${k}" width="${i.w}" height="${i.h}" loading="lazy">`;
	const bare = mk((i, k) => `<figure>${img(i, k)}</figure>`);
	const wrappedNoAttr = mk((i, k) => `<figure><div>${img(i, k)}</div></figure>`);
	const withAttr = mk((i, k) => `<figure><div ${i.attr}="${esc(i.text)}">${img(i, k)}</div></figure>`);
	const pic = mk((i, k) => `<figure><picture ${i.attr}="${esc(i.text)}">${img(i, k)}</picture></figure>`);
	const picNoAttr = mk((i, k) => `<figure><picture>${img(i, k)}</picture></figure>`);
	const d = (a, b, f) => ((f(a) - f(b)) / it.length).toFixed(1);
	console.log(`${t} ${corpus}, page of ${it.length}: attribute on an existing div: raw ${d(withAttr, wrappedNoAttr, Buffer.byteLength)} gzip ${d(withAttr, wrappedNoAttr, gz)} br ${d(withAttr, wrappedNoAttr, br)} | new div wrapper + attribute vs bare img: raw ${d(withAttr, bare, Buffer.byteLength)} gzip ${d(withAttr, bare, gz)} br ${d(withAttr, bare, br)} | new picture + attr vs bare img: raw ${d(pic, bare, Buffer.byteLength)} gzip ${d(pic, bare, gz)} br ${d(pic, bare, br)}`);
}
writeFileSync(`${OUT}/payload-sample.json`, JSON.stringify(Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.items.map((i) => [i.attr, i.text])]))));
