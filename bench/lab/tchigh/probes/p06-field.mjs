// Probe 6: what does one field (unpack + dequantise as a typed default parameter) cost, by form? 100 fields, 200 elements.
import { close, recalc, GIF } from "./recalc.mjs";
const N = 200;
let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const big = (lo = 0) => String(lo + Math.floor(rnd() * 2 ** 24) * 2 ** 26 + Math.floor(rnd() * 2 ** 26));
const K = 100;
const S = (k) => 5 ** (k % 20);
const use = `oklab(calc((${Array.from({ length: K }, (_, k) => `var(--v${k})`).join(" + ")})/50) 0 0)`;
async function run(name, head, expr, cells, rule) {
	const params = Array.from({ length: K }, (_, k) => `--v${k} <number>:${expr(k)}`);
	const css = `@function --q(${head},--g <number>:calc(.5 + mod(var(--n0),4)*.2),${params.join(",")}){result:${use}}`;
	const t = await recalc(css + rule, cells, { reps: 8 });
	console.log(`${name.padEnd(70)} ${t.toFixed(0).padStart(6)} µs/el = ${(t / K).toFixed(2)} µs/field`);
}
const fnCells = Array.from({ length: N }, () => `<img class=w l="--q(${big()},${big()},${big()})" src="${GIF}">`);
const fnRule = `[l]{background:attr(l type(*))}`;
const sortedCells = Array.from({ length: N }, () => `<img class=w l="${big()},${big(2 ** 51)},${big(2 ** 52)}" src="${GIF}">`);
const sortedRule = `[l]{background:--q(attr(l type(*)))}`;
const fnHead = "--n0,--n1,--n2";
const sortedHead = "--n,--n0:min(var(--n)),--n1:clamp(var(--n)),--n2:max(var(--n))";
const x = (k) => `mod(round(down,var(--n${k % 3})/${S(k)}),5)`;
await run("fn: linear, no gain", fnHead, (k) => `calc(.1 + ${x(k)}*.05)`, fnCells, fnRule);
await run("fn: linear with gain", fnHead, (k) => `calc(.1 + var(--g)*(.02 + ${x(k)}*.05))`, fnCells, fnRule);
await run("fn: tan with gain", fnHead, (k) => `calc(.1 + var(--g)*(.02 + .05*tan(${x(k)}*.3 - .6)))`, fnCells, fnRule);
await run("fn: cubic inline with gain (x used 3 times)", fnHead, (k) => `calc(.1 + var(--g)*(.02 + ${x(k)}*(.05 + ${x(k)}*(.01 + ${x(k)}*.002))))`, fnCells, fnRule);
await run("sorted: linear, no gain", sortedHead, (k) => `calc(.1 + ${x(k)}*.05)`, sortedCells, sortedRule);
await run("sorted: tan with gain", sortedHead, (k) => `calc(.1 + var(--g)*(.02 + .05*tan(${x(k)}*.3 - .6)))`, sortedCells, sortedRule);
// typed 6-digit chunks: each word is split once into three typed numbers below 10^6 (a typed <number> keeps 6 digits)
{
	const chunks = [0, 1, 2].flatMap((w) => [0, 1, 2].map((c) => `--h${w * 3 + c} <number>:${c === 2 ? `round(down,var(--n${w})/1e10)` : `mod(round(down,var(--n${w})/${10 ** (5 * c)}),100000)`}`));
	const xs = (k) => `mod(round(down,var(--h${k % 9})/${5 ** (k % 5)}),5)`;
	await run("sorted + typed chunks: tan with gain", `${sortedHead},${chunks.join(",")}`, (k) => `calc(.1 + var(--g)*(.02 + .05*tan(${xs(k)}*.3 - .6)))`, sortedCells, sortedRule);
	await run("fn + typed chunks: tan with gain", `${fnHead},${chunks.join(",")}`, (k) => `calc(.1 + var(--g)*(.02 + .05*tan(${xs(k)}*.3 - .6)))`, fnCells, fnRule);
	await run("fn + typed chunks: linear, no gain", `${fnHead},${chunks.join(",")}`, (k) => `calc(.1 + ${xs(k)}*.05)`, fnCells, fnRule);
}
// index only
await run("fn: index only (mod(round()))", fnHead, (k) => x(k), fnCells, fnRule);
await run("fn: constant typed params", fnHead, (k) => `.${k + 10}`, fnCells, fnRule);
await close();
