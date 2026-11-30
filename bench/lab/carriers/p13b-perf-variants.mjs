// Probe 13b: why are @function decoders slow? Same 4x3 blob render, four decoder styles, 1000 elements.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { brotliCompressSync } from "node:zlib";
import { makeBlobGrid } from "./blobgrid.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const m = makeBlobGrid(4, 3);
const out = JSON.parse(await readFile(new URL(`../../out/lab-carriers-blob4x3/results.json`, import.meta.url), "utf8"));
const rnd = (lo, span) => (BigInt(Math.floor(Math.random() * 2 ** 26)) * BigInt(Math.floor(Math.random() * 2 ** 25)) % span + lo).toString();
const payloads = Array.from({ length: 1000 }, () => `l="${rnd(0n, 1n << 51n)},${rnd(1n << 51n, 1n << 51n)},${rnd(1n << 52n, 1n << 51n)}"`); // 1000 UNIQUE payloads
const pct = (v) => `${+(v * 100).toFixed(2)}%`;
const n = m.cells.length, names = "xyz";
const ref = (j) => `var(--${names[j]})`;
const fld = (l, mul, radix) => `mod(round(down,${ref(l.number)}/${l.divisor * BigInt(mul)}),${radix})`;
const colour = (k) => { const l = m.lay("c", k); return `rgb(calc(${fld(l, 1, 16)}*17) calc(${fld(l, 16, 16)}*17) calc(${fld(l, 256, 16)}*17))`; };
const base = `rgb(${[0, 1, 2].map((ch) => `calc(${fld(m.lay("b", ch), 1, m.bl)}*${m.bs})`).join(" ")})`;
const split = Array.from({ length: m.count }, (_, j) => `--${names[j]}:${m.refs(j)};`).join("");
const grad = (c, k) => `radial-gradient(${pct(m.rx)} ${pct(m.ry)} at ${pct(m.cells[k].cx)} ${pct(m.cells[k].cy)},${c},${m.stopsTable.slice(1, -1).map(([p, a]) => `rgb(from ${c} r g b/${a}) ${p * 100}%`).join(",")},#0000)`;
const variants = {
	"A @function, untyped args (as benchmarked)": m.css,
	"B @function, --k(--c <color>)": m.css.replace("@function --k(--c,--p)", "@function --k(--c <color>,--p)"),
	"C @function --k typed + colours as registered <color> props": (() => {
		const reg = Array.from({ length: n }, (_, k) => `@property --c${k}{syntax:"<color>";inherits:false;initial-value:#000}`).join("");
		const k = m.css.match(/@function --k[^}]*\}\}?/)[0].replace("(--c,--p)", "(--c <color>,--p)");
		return `${reg}${k}[l]{${split}${Array.from({ length: n }, (_, i) => `--c${i}:${colour(i)};`).join("")}background:${m.cells.map((c, i) => `--k(var(--c${i}),${pct(c.cx)} ${pct(c.cy)})`).join(",")} ${base}}`;
	})(),
	"D no @function: registered <color> props, unrolled gradients": (() => {
		const reg = Array.from({ length: n }, (_, k) => `@property --c${k}{syntax:"<color>";inherits:false;initial-value:#000}`).join("");
		return `${reg}[l]{${split}${Array.from({ length: n }, (_, i) => `--c${i}:${colour(i)};`).join("")}background:${m.cells.map((c, i) => grad(`var(--c${i})`, i)).join(",")} ${base}}`;
	})(),
	"E no @function, no @property: unregistered props, unrolled": (() =>
		`[l]{${split}${Array.from({ length: n }, (_, i) => `--c${i}:${colour(i)};`).join("")}background:${m.cells.map((c, i) => grad(`var(--c${i})`, i)).join(",")} ${base}}`)(),
};
const baselineCss = await readFile(new URL("../../../src/css/lqip-decoder.css", import.meta.url), "utf8");
const attr20 = (await import("../../methods/lab-carriers-attr20.mjs")).css;
const lindec4 = (await import("../../methods/lab-carriers-lindec4.mjs")).css;
const lin4 = (await import("../../methods/lab-carriers-lin4.mjs")).css;
const P = {
	"baseline (style=--lqip, unrolled, unregistered)": [baselineCss, () => `style="--lqip:${Math.floor(Math.random() * 2 ** 20) - 2 ** 19}"`],
	"attr20 (@function, untyped args)": [attr20, () => `l="${Math.floor(Math.random() * 2 ** 20)}"`],
	"attr20 with --r(--v,--p) local --c -> typed: n/a": null,
	"lindec4 (@function, 1 number -> 4 colours)": [lindec4, () => `l="${rnd(0n, 12n * 4096n ** 4n)}"`],
	"lin4 (zero-decode stop list)": [lin4, () => `l="${Math.floor(Math.random() * 12) * 15}deg,${[0, 0, 0, 0].map(() => "#" + Math.floor(Math.random() * 4096).toString(16).padStart(3, "0")).join(",")}"`],
};
const browser = await chromium.launch();
let refShot;
const all = [...Object.entries(variants).map(([k, css]) => [k, css, null]), ...Object.entries(P).filter(([, v]) => v).map(([k, [css, gen]]) => [k, css, gen])];
for (const [name, css, gen] of all) {
	const times = [];
	let shot;
	for (let rep = 0; rep < 3; rep++) {
		const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		let body = "";
		for (let i = 0; i < 1000; i++) body += `<img ${gen ? gen() : payloads[i]} width=120 height=80 src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">`;
		await page.setContent(`<style>body{margin:0}img{width:120px;height:80px}${css}</style>${body}`);
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		const { metrics } = await cdp.send("Performance.getMetrics");
		times.push(metrics.find((x) => x.name === "RecalcStyleDuration").value * 1000);
		if (rep === 0) shot = (await page.screenshot()).toString("base64");
		await page.close();
	}
	refShot ??= shot;
	console.log(`${name.padEnd(62)} recalc ${Math.min(...times).toFixed(0).padStart(5)} ms/1000  css ${String(css.length).padStart(5)} B raw ${String(brotliCompressSync(Buffer.from(css)).length).padStart(4)} B br  ${gen ? "" : "pixels " + (shot === refShot ? "identical to A" : "DIFFER")}`);
}
await browser.close();
