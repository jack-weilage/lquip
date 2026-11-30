// Probe 3: where does the style-recalc time of the separable decoder go?
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { configs } from "../configs.mjs";
import { build } from "../gen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
const N = 200;
const name = process.argv[2] ?? "dct-d15";
const codec = await build(configs[name]);
const out = JSON.parse(await readFile(new URL(`../../../out/lab-tclow-${name}/results.json`, import.meta.url), "utf8"));
const payloads = out.perImage.map((r) => r.payload);
const cells = Array.from({ length: N }, (_, i) => `<img class=w ${payloads[i % payloads.length]}>`).join("");
async function recalc(css) {
	let best = Infinity;
	for (let rep = 0; rep < 5; rep++) {
		const page = await browser.newPage({ viewport: { width: 2400, height: 3300 } });
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		await page.setContent(`<!doctype html><style>img.w{display:inline-block;width:240px;height:160px}${css}</style><body></body>`);
		const get = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
		const m0 = await get();
		await page.evaluate((html) => { document.body.innerHTML = html; return document.body.offsetHeight; }, cells);
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		const m1 = await get();
		best = Math.min(best, ((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1e6) / N);
		await page.close();
	}
	return best;
}
const css = codec.css;
const vars = [...css.matchAll(/(--[A-Za-z_0-9]+) <number>/g)].map((m) => m[1]).filter((v) => !/^--[LAB]\d/.test(v));
const dStart = css.indexOf("@function --d(");
const resStart = css.indexOf("){result:", dStart);
const resEnd = css.indexOf("}", resStart);
const variants = {
	full: css,
	"outer params only, constant result": `${css.slice(0, resStart)}){result:#789}${css.slice(resEnd + 1)}`,
	"outer params, result uses every param once": `${css.slice(0, resStart)}){result:oklab(calc(${vars.map((v) => `var(${v})`).join(" + ")}) 0 0)}${css.slice(resEnd + 1)}`,
	"rows with constant blob colours": css.replace(/oklab\(calc\(var\(--L0\)[^#]*?\),#0000/g, "#789,#0000"),
	"untyped index params": css.replace(/(--[A-Za-z_0-9]+) <number>:(mod\(round\(down|round\(down|mod\(var\(--n\))/g, "$1:$2"),
	"untyped index + value params": css.slice(0, dStart) + css.slice(dStart).replace(/(--[A-Za-z_0-9]+) <number>:(mod\(round\(down|round\(down|mod\(var\(--n\))/g, "$1:$2").replace(/(--[a-zA-Z]) <number>:calc/g, "$1:calc"),
	"no decode: constant args": `${css.slice(0, dStart)}@function --d(--n,${vars.filter((v) => v !== "--n").map((v) => `${v} <number>:.1`).join(",")}${css.slice(resStart)}`,
};
for (const [k, v] of Object.entries(variants)) console.log(`${name} ${k.padEnd(45)} ${(await recalc(v)).toFixed(0).padStart(6)} µs/el  (${v.length} B)`);
await browser.close();
