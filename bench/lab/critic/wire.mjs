// Real transfer cost of a placeholder method.
//
//   bun bench/lab/critic/wire.mjs [method-id ...] [--corpus holdout] [--n 50] [--json out.json] [--verbose]
//
// For every method it takes the payloads the harness recorded (bench/out/<id>/results.json, field "payload"),
// builds a realistic gallery page with one <img> per image (src/srcset/sizes/alt/width/height/class/loading, link,
// caption), once without and once with the method's markup, compresses both and reports
//
//   raw      bytes the markup adds per image (attribute text + separating space + any wrapper/inner markup)
//   br11     marginal brotli-11 bytes per image   (static / CDN-cached HTML)
//   br5      marginal brotli-5 bytes per image    (typical on-the-fly HTML compression)
//   gz9/gz6  marginal gzip bytes per image
//   H        information bytes per image (method's `bits` / 8) and br11/H, the wire overhead of the carrier
//   css      decoder stylesheet raw / gzip-9 / brotli-11 (from the harness result)
//   b/e      break-even image count against the baseline: css_br + n*br11 below baseline's from n images on
//
// Marginal cost is measured on the whole page, so boilerplate such as  l="  or  style="--lqip:  that the compressor
// turns into a back-reference is charged what it really costs. Wrapper-element methods (element "div") are reported
// twice: with the attribute placed on a <picture> that the page has anyway, and with a wrapper added just for it.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "..", "out");

// ---- deterministic page content -------------------------------------------------------------
function rng(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
const WORDS = "harbour morning light over the old town market street with bicycles a quiet lake at dusk mountain ridge under clouds portrait of woman in red scarf fishing boats moored by pier window flowers painted door stone bridge autumn forest path lighthouse on cliff children playing beach parrot close up city skyline night rain cafe table two cups coffee field sunflowers summer storm coming motorbike race corner white horse fence snow cabin pine trees".split(" ");
const SLUGS = "travel food people nature city archive stories places".split(" ");
function sentence(rand, min, max) {
	const n = min + Math.floor(rand() * (max - min + 1));
	const out = [];
	for (let i = 0; i < n; i++) out.push(WORDS[Math.floor(rand() * WORDS.length)]);
	const text = out.join(" ");
	return text[0].toUpperCase() + text.slice(1);
}
const hex = (rand, n) => Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join("");

/**
 * items: [{ name, attrs (string, without leading space), inner, wrapper }]
 * mode:  "none" (page without placeholders) | "with"
 * layout: "img" (bare <img>) | "picture" (page uses <picture><source><img></picture> anyway) | "addwrap" (a <div> is
 *         added around the <img> only when the placeholder needs it)
 */
export function buildPage(items, mode, layout = "img") {
	const rand = rng(20261130);
	const cards = items.map((item, i) => {
		const slug = SLUGS[Math.floor(rand() * SLUGS.length)];
		const id = hex(rand, 10);
		const w = [1600, 1920, 1280, 2048, 1440][Math.floor(rand() * 5)];
		const ar = [1.5, 1.5, 1.3333, 0.6667, 1, 1.7778][Math.floor(rand() * 6)];
		const h = Math.round(w / ar);
		const alt = sentence(rand, 4, 9);
		const title = sentence(rand, 2, 5);
		const date = `2026-${String(1 + Math.floor(rand() * 11)).padStart(2, "0")}-${String(1 + Math.floor(rand() * 28)).padStart(2, "0")}`;
		const base = `/media/${date.slice(0, 7).replace("-", "/")}/${item.name}-${id}`;
		const ph = mode === "with" ? ` ${item.attrs}` : "";
		const inner = mode === "with" ? (item.inner ?? "") : "";
		const imgAttrs = `src="${base}-800.jpg" srcset="${base}-400.jpg 400w, ${base}-800.jpg 800w, ${base}-1600.jpg 1600w" sizes="(min-width: 60em) 33vw, 100vw" width="${w}" height="${h}" alt="${alt}" loading="${i < 3 ? "eager" : "lazy"}" decoding="async" class="card__img"`;
		let media;
		if (layout === "picture") media = `<picture${item.wrapper ? ph : ""}>${item.wrapper ? inner : ""}<source type="image/avif" srcset="${base}-400.avif 400w, ${base}-800.avif 800w, ${base}-1600.avif 1600w" sizes="(min-width: 60em) 33vw, 100vw"><img ${imgAttrs}${item.wrapper ? "" : ph}></picture>`;
		else if (layout === "addwrap" && item.wrapper) media = mode === "with" ? `<div${ph}>${inner}<img ${imgAttrs}></div>` : `<img ${imgAttrs}>`;
		else media = `<img ${imgAttrs}${ph}>`;
		return `<li class="card"><a class="card__link" href="/${slug}/${title.toLowerCase().replaceAll(" ", "-")}-${id.slice(0, 5)}/">${media}<h2 class="card__title">${title}</h2></a><p class="card__meta"><time datetime="${date}">${date}</time> · <a href="/${slug}/">${slug}</a></p></li>`;
	});
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Stories · Example Photo Journal</title><meta name="description" content="A photo journal: travel, food, people and places."><link rel="stylesheet" href="/assets/site.4f9a1c.css"><link rel="icon" href="/favicon.svg"><link rel="alternate" type="application/rss+xml" href="/feed.xml"></head><body class="home"><a class="skip" href="#main">Skip to content</a><header class="site-header"><a class="site-header__logo" href="/">Example Photo Journal</a><nav class="site-nav"><ul>${SLUGS.map((s) => `<li><a href="/${s}/">${s[0].toUpperCase() + s.slice(1)}</a></li>`).join("")}</ul></nav></header><main id="main"><h1 class="page-title">Latest stories</h1><ul class="cards">\n${cards.join("\n")}\n</ul><nav class="pagination"><a href="/page/2/" rel="next">Older stories</a></nav></main><footer class="site-footer"><p>© 2026 Example Photo Journal. All photographs are the property of their authors.</p><ul><li><a href="/about/">About</a></li><li><a href="/contact/">Contact</a></li><li><a href="/privacy/">Privacy</a></li></ul></footer></body></html>\n`;
}

export function sizes(text) {
	const buffer = Buffer.from(text);
	const br = (q) => brotliCompressSync(buffer, { params: { [constants.BROTLI_PARAM_QUALITY]: q, [constants.BROTLI_PARAM_SIZE_HINT]: buffer.length } }).length;
	return { raw: buffer.length, br11: br(11), br5: br(5), gz9: gzipSync(buffer, { level: 9 }).length, gz6: gzipSync(buffer, { level: 6 }).length };
}

/** Marginal cost per image of a list of items under one page layout. */
export function marginal(items, layout) {
	const without = sizes(buildPage(items, "none", layout));
	const withPh = sizes(buildPage(items, "with", layout));
	const out = {};
	for (const k of Object.keys(without)) out[k] = (withPh[k] - without[k]) / items.length;
	return out;
}

/** Splits a harness payload string (attrText + inner) into attribute text and inner markup. */
function splitPayload(payload) {
	const at = payload.search(/<[a-z]/i);
	// attribute values are escaped by the harness, so a raw "<" followed by a letter only starts inner markup
	const quoteEnd = payload.lastIndexOf('"');
	if (at > quoteEnd) return { attrs: payload.slice(0, at), inner: payload.slice(at) };
	return { attrs: payload, inner: "" };
}

export function loadMethod(id, corpus = "corpus", n = Infinity) {
	const file = join(OUT, id, corpus === "corpus" ? "results.json" : `results.${corpus}.json`);
	if (!existsSync(file)) return null;
	const r = JSON.parse(readFileSync(file, "utf8"));
	const items = r.perImage.slice(0, n).map((p) => ({ name: p.name, ...splitPayload(p.payload), wrapper: r.element === "div" }));
	return { result: r, items };
}

function measure(id, corpus, n) {
	const m = loadMethod(id, corpus, n);
	if (!m) return null;
	const r = m.result;
	const layouts = r.element === "div" ? ["picture", "addwrap"] : ["img"];
	const rows = [];
	for (const layout of layouts) {
		const w = marginal(m.items, layout);
		rows.push({ id, layout, element: r.element, n: m.items.length, dE: r.aggregate.dE, ssim: r.aggregate.ssim, bits: r.bitsPerImage, harnessBytes: r.aggregate.bytesMean, ...w, css: r.css });
	}
	return rows;
}

const DEFAULT_IDS = [
	"baseline",
	// decimal-integer carriers
	"lab-enc20-attr", "lab-tclow-sep-d6", "lab-tclow-dct-d8", "lab-tclow-dct-d10", "lab-tclow-dct-d12", "lab-tclow-dct-d16", "lab-carriers-lindec4",
	"lab-priorart-lumagrid-4x3-attr", "lab-priorart-lumagrid-6x4-84b", "lab-priorart-lumagrid-8x6-107b", "lab-priorart-lumagrid-8x6-180b", "lab-priorart-lumagrid-12x8-227b",
	"lab-carriers-blob4x3", "lab-newcss-fngrid-6x4", "lab-wildcards-hfrac-abs",
	// scalable decimal (this lab): one stylesheet, per-image length
	"lab-critic-prog-p16-l40-f19", "lab-critic-prog-p16-l30-f19", "lab-critic-prog-p16-l20-f19", "lab-critic-prog-p16-l15-f19", "lab-critic-prog-p16-l10-f19", "lab-critic-prog-p16-l00",
	// hex carriers
	"lab-priorart-frzi3", "lab-priorart-gaubee-auto", "lab-carriers-polar6",
	// gradient paste
	"lab-carriers-lin3", "lab-carriers-lin4", "lab-carriers-lin6", "lab-carriers-cross33",
	// font strings
	"lab-font2-n4", "lab-font2-n6", "lab-font2-n12", "lab-font2-n24", "lab-font2-n48", "lab-font2-n96", "lab-font2-n192", "lab-wildcards-fontvq-3x2-n24",
	// reference
	"lab-priorart-ref-datauri-webp-8", "lab-priorart-ref-datauri-webp-16",
];

if (import.meta.main) {
	const args = process.argv.slice(2);
	const opt = (name) => { const i = args.indexOf(`--${name}`); return i === -1 ? undefined : args[i + 1]; };
	const valueFlags = new Set(["corpus", "n", "json"]);
	const ids = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--") && valueFlags.has(args[i - 1].slice(2))));
	const corpus = opt("corpus") ?? "corpus";
	const n = opt("n") ? Number(opt("n")) : Infinity;
	const rows = [];
	for (const id of ids.length ? ids : DEFAULT_IDS) {
		const r = measure(id, corpus, n);
		if (!r) { console.error(`(no ${corpus} results for ${id}, skipped)`); continue; }
		rows.push(...r);
	}
	const base = (measure("baseline", corpus, n) ?? [null])[0];
	const f = (v, d = 1) => (v == null ? "-" : v.toFixed(d));
	console.log(`page: ${rows[0]?.n} images (${corpus}); marginal bytes per image; H = bits/8; b/e = images from which css_br + n*br11 is below the baseline's`);
	console.log(`${"method".padEnd(36)} ${"layout".padEnd(8)} ${"dE".padStart(5)} ${"ssim".padStart(5)} ${"raw".padStart(6)} ${"br11".padStart(6)} ${"br5".padStart(6)} ${"gz9".padStart(6)} ${"gz6".padStart(6)} ${"H".padStart(5)} ${"br11/H".padStart(6)} ${"raw/br".padStart(6)} ${"cssRaw".padStart(6)} ${"cssGz".padStart(6)} ${"cssBr".padStart(6)} ${"b/e".padStart(7)}`);
	for (const r of rows) {
		const H = r.bits ? r.bits / 8 : null;
		let be = "-";
		if (base && r.css && r.id !== "baseline") {
			const dCss = r.css.brotli - base.css.brotli;
			const dImg = base.br11 - r.br11;
			be = dCss <= 0 && dImg >= 0 ? "always" : dCss > 0 && dImg <= 0 ? "never" : dCss <= 0 ? `<${Math.floor(dCss / dImg)}` : String(Math.ceil(dCss / dImg));
		}
		r.breakEven = be;
		console.log(`${r.id.padEnd(36)} ${r.layout.padEnd(8)} ${f(r.dE, 2).padStart(5)} ${f(r.ssim, 3).padStart(5)} ${f(r.raw).padStart(6)} ${f(r.br11).padStart(6)} ${f(r.br5).padStart(6)} ${f(r.gz9).padStart(6)} ${f(r.gz6).padStart(6)} ${f(H).padStart(5)} ${(H ? f(r.br11 / H, 2) : "-").padStart(6)} ${f(r.raw / r.br11, 2).padStart(6)} ${String(r.css?.raw ?? "-").padStart(6)} ${String(r.css?.gzip ?? "-").padStart(6)} ${String(r.css?.brotli ?? "-").padStart(6)} ${be.padStart(7)}`);
	}
	if (opt("json")) writeFileSync(opt("json"), JSON.stringify(rows, null, "\t"));
}
