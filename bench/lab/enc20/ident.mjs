// Pixel identity of every decoder candidate against src/css/lqip-decoder.css over random payloads
// (the first 256 sweep all base colours), plus what an engine without @function would paint.
// Usage: bun bench/lab/enc20/ident.mjs [n=2048]
import { chromium, diff, samplePayloads, shoot } from "./chrome.mjs";
import { candidates, fnCascadeVar, shipped, sizes } from "./decoders.mjs";

const n = Number(process.argv[2] ?? 2048);
const browser = await chromium.launch();
const values = samplePayloads(n, 20);
const carriers = { style: (v) => `style="--lqip:${v - 2 ** 19}"`, attr: (v) => `l="${v - 2 ** 19}"` };
const s0 = sizes(shipped);
console.log(`${"decoder".padEnd(30)} ${"raw".padStart(5)} ${"gzip".padStart(5)} ${"br".padStart(5)}   differing px / total, max channel diff   (${n} payloads at 120x80 and 80x120)`);
console.log(`${"shipped".padEnd(30)} ${String(s0.raw).padStart(5)} ${String(s0.gzip).padStart(5)} ${String(s0.brotli).padStart(5)}   reference`);
const refs = {};
for (const [w, h] of [[120, 80], [80, 120]]) refs[`${w}x${h}`] = await shoot(browser, shipped, values.map(carriers.style), { w, h });
const run = async (name, css, carrier) => {
	let px = 0, total = 0, max = 0, errors = 0;
	for (const [w, h] of [[120, 80], [80, 120]]) {
		const shot = await shoot(browser, css, values.map(carriers[carrier]), { w, h });
		const d = diff(refs[`${w}x${h}`], shot);
		px += d.px; total += d.total; max = Math.max(max, d.max); errors += shot.errors.length;
	}
	const s = sizes(css);
	console.log(`${name.padEnd(30)} ${String(s.raw).padStart(5)} ${String(s.gzip).padStart(5)} ${String(s.brotli).padStart(5)}   ${px} / ${total}, max ${max}${errors ? `  console errors ${errors}` : ""}`);
};
const only = process.argv[3]?.split(",");
for (const [name, c] of Object.entries(candidates)) if (!only || only.includes(name)) await run(name, c.css, c.carrier);
// Simulated engine without @function: make the dashed functions unparseable. Expect the flat base
// colour (differs from shipped everywhere, by design); printed to show the fallback path is live.
// (Every dashed function has to go: a declaration that contains any of them always parses in Chromium.)
const broken = (css) => css.replaceAll("--g(", "nope(").replaceAll("--b(", "nopb(").replaceAll("--a(", "nopa(");
if (!only) {
	await run("fnFlatC w/o @function (sim.)", broken(candidates.fnFlatC.css), "style");
	await run("fnCascade w/o @function (sim.)", broken(candidates.fnCascade.css), "style");
}
// ... and check that simulated fallback equals a plain flat base colour.
{
	const N = "(var(--lqip) + 524288)";
	const flat = `[style*="--lqip:"]{background:oklab(calc(mod(round(down,${N}/64),4)*.2 + .2) calc(mod(round(down,${N}/8),8)*.0875 - .35) calc(mod(${N},8)*.0875 - .2625))}`;
	const a = await shoot(browser, flat, values.map(carriers.style), {});
	for (const name of ["fnFlat", "fnFlatC", "fnCascade"]) {
		const d = diff(a, await shoot(browser, broken(candidates[name].css), values.map(carriers.style), {}));
		console.log(`${name} fallback vs flat base colour: ${d.px} / ${d.total} px differ, max ${d.max}`);
	}
	const white = await shoot(browser, "", values.map(carriers.style), {});
	const d = diff(white, await shoot(browser, broken(fnCascadeVar), values.map(carriers.style), {}));
	console.log(`fnCascadeVar fallback vs no stylesheet at all: ${d.px} / ${d.total} px differ (0 = paints nothing)`);
}
await browser.close();
