// Decode exactness of the tchigh carriers, checked independently of bench/lab/tchigh/fuzz*.mjs.
//   bun bench/lab/verify/tchigh-report/exact.mjs [config ...] [--random 300]
//
// 1. static: word ranges, ascending guarantee, bits lost to sorting (against the same digits in the fn carrier)
// 2. browser, exact integers: every field index is read back through a registered <number> custom property
//    (--rK: --FK(attr(l type(*)))) and compared with the JS model's unpack(); the sorted split (min/clamp/max) is read
//    back the same way. Payloads: all-zero, all-max, per-word min/max combinations, one-hot / one-cold per field,
//    random, and every corpus + holdout payload the harness recorded.
// 3. browser, sorted split on raw lists: permutations, equal words, words at 2^53.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { configs } from "../../tchigh/configs.mjs";
import { build } from "../../tchigh/gen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "..", "..", "out");

const args = process.argv.slice(2);
const nRandom = args.includes("--random") ? Number(args[args.indexOf("--random") + 1]) : 300;
const LISTED = ["s96-n8x6", "s103-n10x7", "s129-n10x7", "s149-n12x8", "s149-n12x8-blobs", "f199-n12x8", "f265-n12x8", "pcm126-n8x6-q4", "pcm170-n10x7-q4", "pcm211-n10x7-q6"];
const names = args.filter((a) => configs[a]).length ? args.filter((a) => configs[a]) : LISTED;

export function edgePayloads(codec, nRand, seed0 = 987654321) {
	const F = codec.fields.length;
	const W = codec.wordInfo.length;
	const out = [];
	const add = (label, idx) => out.push({ label, idx });
	add("all-zero", codec.fields.map(() => 0));
	add("all-max", codec.fields.map((f) => f.m - 1));
	for (let mask = 1; mask < (1 << W) - 1; mask++) add(`words-max-${mask.toString(2).padStart(W, "0")}`, codec.fields.map((f) => ((mask >> f.w) & 1 ? f.m - 1 : 0)));
	for (let f = 0; f < F; f++) {
		add(`one-hot ${codec.fields[f].name}`, codec.fields.map((g, i) => (i === f ? g.m - 1 : 0)));
		add(`one-cold ${codec.fields[f].name}`, codec.fields.map((g, i) => (i === f ? 0 : g.m - 1)));
		if (codec.fields[f].m > 2) add(`one-1 ${codec.fields[f].name}`, codec.fields.map((g, i) => (i === f ? 1 : g.m - 1)));
	}
	let seed = seed0;
	const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
	for (let i = 0; i < nRand; i++) add("random", codec.fields.map((f) => Math.floor(rnd() * f.m)));
	return out;
}

/** Payloads the harness recorded: attribute text -> words -> field indices. */
export function recordedPayloads(codec, name) {
	const out = [];
	for (const [corpus, file] of [["corpus", "results.json"], ["holdout", "results.holdout.json"]]) {
		const path = join(OUT, `lab-tchigh-${name}`, file);
		if (!existsSync(path)) continue;
		for (const p of JSON.parse(readFileSync(path, "utf8")).perImage) {
			const text = /l="([^"]*)"/.exec(p.payload)[1];
			const words = text.replace(/^--q\(|\)$/g, "").split(",").map(Number);
			out.push({ label: `${corpus}:${p.name}`, idx: codec.unpack(words), text });
		}
	}
	return out;
}

function fieldExpr(f) {
	const word = `var(--n${f.w})`;
	if (f.top) { const x = f.S === 1 ? word : `round(down,${word}/${f.S})`; return f.off ? `(${x} - ${f.off})` : x; }
	return f.S === 1 ? `mod(${word},${f.m})` : `mod(round(down,${word}/${f.S}),${f.m})`;
}

if (import.meta.main) {
	const browser = await chromium.launch();
	const report = {};
	for (const name of names) {
		const codec = await build(configs[name]);
		const { fields, wordInfo, cfg } = codec;
		const W = wordInfo.length;
		const sorted = cfg.carrier === "sorted";
		const limits = cfg.digits.map((d) => Math.min(10 ** d, 2 ** 53));
		// ---- 1. static ----------------------------------------------------------------------------
		const lo = wordInfo.map((_, w) => { const top = fields.find((f) => f.w === w && f.top); return top ? top.off * top.S : 0; });
		const hi = wordInfo.map((wi) => wi.end - 1);
		const ascending = hi.every((v, w) => w === W - 1 || v < lo[w + 1]);
		const inRange = hi.every((v, w) => v < limits[w]);
		const capBits = limits.reduce((a, v) => a + Math.log2(v), 0);
		let fnBits = null;
		if (sorted) fnBits = (await build({ ...configs[name], carrier: "fn" })).bits;
		const stat = { carrier: cfg.carrier, words: W, fields: fields.length, bits: codec.bits, capBits, fnBits, lo, hi, limits, ascending, inRange };
		// the field expressions this script evaluates must be the ones in the stylesheet
		const missing = fields.filter((f) => !/^P\d/.test(f.name) && !codec.css.includes(fieldExpr(f).replace(/^\((.*)\)$/, "$1")));
		stat.exprNotInCss = missing.map((f) => f.name);

		// ---- 2. field indices in the browser --------------------------------------------------------
		const payloads = [...edgePayloads(codec, nRandom), ...recordedPayloads(codec, name)];
		for (const p of payloads) {
			const words = codec.pack(p.idx);
			const back = codec.unpack(words);
			if (back.some((v, i) => v !== p.idx[i])) throw new Error(`${name}: JS pack/unpack mismatch on ${p.label}`);
			if (sorted && words.some((v, i) => i && v <= words[i - 1])) throw new Error(`${name}: words not ascending on ${p.label}`);
			if (words.some((v, w) => v >= limits[w])) throw new Error(`${name}: word above its limit on ${p.label}`);
			p.words = words;
			const attr = codec.wrap(p.idx).attrs.l;
			if (p.text != null && p.text !== attr) throw new Error(`${name}: re-packed attribute differs from the recorded one on ${p.label}`);
			p.attr = attr;
		}
		const split = W === 1 ? ["var(--n)"] : W === 2 ? ["min(var(--n))", "max(var(--n))"] : ["min(var(--n))", "clamp(var(--n))", "max(var(--n))"];
		const head = sorted ? ["--n", ...split.map((e, w) => `--n${w}:${e}`)] : wordInfo.map((_, w) => `--n${w}`);
		let css = "";
		fields.forEach((f, i) => { css += `@property --r${i}{syntax:"<number>";inherits:false;initial-value:-99}@function --F${i}(${head.join(",")}){result:calc(${fieldExpr(f)})}`; });
		wordInfo.forEach((_, w) => { css += `@property --w${w}{syntax:"<number>";inherits:false;initial-value:-99}@function --W${w}(${head.join(",")}){result:var(--n${w})}`; });
		// words are read back as (decoded word - expected word), because getPropertyValue() prints 6 significant digits
		const wordRules = (lists, expect) => lists.map((l, e) => `#e${e}{${expect[e].map((v, w) => `--w${w}:calc(--W${w}(${sorted ? "attr(l type(*))" : l.join(",")}) - ${v})`).join(";")}}`).join("");
		const baseCss = css;
		if (sorted) css += `[l]{${fields.map((_, i) => `--r${i}:--F${i}(attr(l type(*)))`).join(";")}}`;
		// fn carrier: the attribute is the call itself, so the test calls are written per element with the same arguments
		else css += payloads.map((p, e) => `#e${e}{${fields.map((_, i) => `--r${i}:--F${i}(${p.words.join(",")})`).join(";")}}`).join("");
		css += wordRules(payloads.map((p) => p.words), payloads.map((p) => p.words));
		const page = await browser.newPage();
		await page.setContent(`<!doctype html><style>${css}</style>${payloads.map((p, e) => `<i id="e${e}" l="${p.attr}"></i>`).join("")}`);
		const got = await page.evaluate(([F, Wn]) => [...document.querySelectorAll("i")].map((el) => { const cs = getComputedStyle(el); return { f: Array.from({ length: F }, (_, i) => cs.getPropertyValue(`--r${i}`)), w: Array.from({ length: Wn }, (_, i) => cs.getPropertyValue(`--w${i}`)) }; }), [fields.length, W]);
		await page.close();
		let bad = 0, checked = 0, badWords = 0, firstBad = null;
		payloads.forEach((p, e) => {
			p.idx.forEach((v, i) => { checked++; if (Number(got[e].f[i]) !== v) { bad++; firstBad ??= `${p.label} field ${fields[i].name}: css ${got[e].f[i]} model ${v}`; } });
			p.words.forEach((v, w) => { if (got[e].w[w] !== "0") { badWords++; firstBad ??= `${p.label} word ${w}: css - model = ${got[e].w[w]} (model ${v})`; } });
		});
		stat.exact = { payloads: payloads.length, edge: payloads.filter((p) => !p.label.includes(":") && p.label !== "random").length, random: nRandom, recorded: payloads.filter((p) => p.label.includes(":")).length, fieldValues: checked, fieldMismatches: bad, wordMismatches: badWords, firstBad, maxWord: Math.max(...payloads.flatMap((p) => p.words)) };

		// ---- 3. sorted split on raw lists -----------------------------------------------------------
		if (sorted) {
			const M = 2 ** 53;
			const lists = W === 2
				? [[1, 2], [2, 1], [5, 5], [0, 0], [0, M - 1], [M - 1, 0], [M - 2, M - 1], [M - 1, M - 2], [M - 1, M - 1], [M - 1, M], [hi[0], lo[1]], [lo[1], hi[0]]]
				: [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1], [5, 5, 5], [5, 5, 7], [5, 7, 5], [7, 5, 5], [5, 7, 7], [7, 5, 7], [7, 7, 5], [0, 0, 0], [M - 3, M - 2, M - 1], [M - 1, M - 2, M - 3], [M - 2, M - 1, M - 3], [hi[0], lo[1], lo[2]], [lo[1], hi[0], lo[2]], [lo[2], lo[1], hi[0]]];
			const page2 = await browser.newPage();
			const expect = lists.map((l) => [...l].sort((a, b) => a - b));
			await page2.setContent(`<!doctype html><style>${baseCss}${wordRules(lists, expect)}</style>${lists.map((l, e) => `<i id="e${e}" l="${l.join(",")}"></i>`).join("")}`);
			const res = await page2.evaluate((Wn) => [...document.querySelectorAll("i")].map((el) => { const cs = getComputedStyle(el); return Array.from({ length: Wn }, (_, i) => cs.getPropertyValue(`--w${i}`)); }), W);
			await page2.close();
			stat.split = lists.map((l, e) => {
				return { list: l.join(","), expected: expect[e].join(","), cssMinusExpected: res[e].join(","), sortedOk: res[e].every((v) => v === "0") };
			});
		}
		report[name] = stat;
		const lost = fnBits != null ? ` | same digits in the fn carrier ${fnBits.toFixed(2)} bits (sorting costs ${(fnBits - codec.bits).toFixed(2)})` : "";
		console.log(`${name.padEnd(18)} ${cfg.carrier.padEnd(6)} ${W} words, ${fields.length} fields, ${codec.bits.toFixed(2)} bits of ${capBits.toFixed(2)} available${lost}`);
		console.log(`  ranges: ${lo.map((v, w) => `[${v}, ${hi[w]}] < ${limits[w]}`).join("  ")}  ascending by construction: ${sorted ? ascending : "n/a"}, inside limits: ${inRange}${stat.exprNotInCss.length ? `  EXPRESSIONS NOT FOUND IN CSS: ${stat.exprNotInCss}` : ""}`);
		console.log(`  browser vs model: ${stat.exact.payloads} payloads (${stat.exact.edge} edge, ${nRandom} random, ${stat.exact.recorded} recorded), ${checked} field values, ${bad} mismatches; word read-back mismatches ${badWords}; largest word ${stat.exact.maxWord}${firstBad ? `; first: ${firstBad}` : ""}`);
		if (stat.split) for (const s of stat.split) if (!s.sortedOk) console.log(`  split of "${s.list}": decoded minus ascending = ${s.cssMinusExpected}`);
		if (stat.split) console.log(`  split: ${stat.split.filter((s) => s.sortedOk).length}/${stat.split.length} raw lists come back in ascending order`);
	}
	await browser.close();
	writeFileSync(join(HERE, "exact.json"), JSON.stringify(report, null, "\t"));
}
