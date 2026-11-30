// Probe 1: what does style recalc cost per construct? Synthetic decoders, 200 elements with unique random payloads.
import { close, recalc, GIF } from "./recalc.mjs";
const N = 200;
let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const big = () => String(Math.floor(rnd() * 2 ** 26) * 2 ** 26 + Math.floor(rnd() * 2 ** 26));
const cellsFn = (words) => Array.from({ length: N }, () => `<img class=w l="--q(${Array.from({ length: words }, big).join(",")})" src="${GIF}">`);
const rule = `[l]{background:attr(l type(*))}`;
const c = (i) => (0.1 + ((i * 37) % 17) / 40).toFixed(3);
const out = [];
async function run(name, css, words = 4) {
	const t = await recalc(css + rule, cellsFn(words));
	out.push([name, t, css.length]);
	console.log(`${name.padEnd(70)} ${t.toFixed(0).padStart(6)} µs/el  (${css.length} B)`);
}
// --- unpack: K fields, each index param + cubic value param -----------------------------------------
const fieldsCss = (K, { idx = true, deg = 3, typed = true } = {}) => {
	const p = [];
	for (let k = 0; k < K; k++) {
		const w = 1 + (k % 4);
		const S = 3 ** (k % 30);
		const x = `mod(round(down,var(--n${w})/${S}),3)`;
		const T = typed ? " <number>" : "";
		if (deg === 1) p.push(`--v${k}${T}:calc(.1 + ${x}*.05)`);
		else if (idx) { p.push(`--i${k}${T}:${x}`); p.push(`--v${k}${T}:calc(.1 + var(--i${k})*(.05 + var(--i${k})*(.01 + var(--i${k})*.002)))`); }
		else p.push(`--v${k}${T}:calc(.1 + ${x}*(.05 + ${x}*(.01 + ${x}*.002)))`);
	}
	return p;
};
const sumAll = (K) => `oklab(calc((${Array.from({ length: K }, (_, k) => `var(--v${k})`).join(" + ")})/${K * 0.4}) 0 0)`;
for (const K of [0, 25, 50, 100]) await run(`unpack K=${K} idx+cubic, flat result`, `@function --q(--n1,--n2,--n3,--n4${K ? "," : ""}${fieldsCss(K).join(",")}){result:${K ? sumAll(K) : "#789"}}`);
await run(`unpack K=100 inline cubic (no index param)`, `@function --q(--n1,--n2,--n3,--n4,${fieldsCss(100, { idx: false }).join(",")}){result:${sumAll(100)}}`);
await run(`unpack K=100 linear`, `@function --q(--n1,--n2,--n3,--n4,${fieldsCss(100, { deg: 1 }).join(",")}){result:${sumAll(100)}}`);
await run(`unpack K=100 linear, result does not use them`, `@function --q(--n1,--n2,--n3,--n4,${fieldsCss(100, { deg: 1 }).join(",")}){result:#789}`);
// --- node stage: 96 nodes, each a T-term sum of typed params; as radial tiles or hard-stop rows -----------
const U = 12;
const outer = (K) => fieldsCss(K, { deg: 1 });
const rowFn = (T, kind, nx = 12, extra = "") => {
	const Ls = Array.from({ length: U }, (_, u) => `--L${u} <number>:calc(${Array.from({ length: 5 }, (_, v) => `var(--v${(u * 5 + v) % 60})*var(--q${v})`).join(" + ")})`);
	const node = (i) => `oklab(calc(${Array.from({ length: T }, (_, u) => `var(--L${u})*${c(i * 13 + u)}`).join(" + ")}) 0 0${kind === "cells" ? "/.8" : ""})`;
	const body = kind === "cells"
		? `linear-gradient(90deg,${Array.from({ length: nx }, (_, i) => `${node(i)} ${i ? "0 " : ""}${i < nx - 1 ? `${((i + 1) / nx * 100).toFixed(3)}%` : ""}`.trim()).join(",")}) 0 var(--y)/100% 12.5% no-repeat`
		: Array.from({ length: nx }, (_, i) => `radial-gradient(closest-side,${node(i)},#0000) ${(i * 9).toFixed(1)}% var(--y)`).join(",");
	return `@function --r(--y,--q0,--q1,--q2,--q3,--q4,${Ls.join(",")}${extra}){result:${body}}`;
};
const rowsCall = (ny = 8) => Array.from({ length: ny }, (_, j) => `--r(${(j * 100 / 7).toFixed(2)}%,${[0, 1, 2, 3, 4].map((v) => c(j * 5 + v)).join(",")})`).join(",");
const full = (T, kind, nx = 12, ny = 8) => `${rowFn(T, kind, nx)}@function --q(--n1,--n2,--n3,--n4,${outer(60).join(",")}){result:${rowsCall(ny)},#789}`;
for (const kind of ["blobs", "cells"]) for (const T of [1, 4, 8, 12]) await run(`K=60 linear + 8 rows x 12 ${kind}, ${T}-term node sums`, full(T, kind) + (kind === "blobs" ? "[l]{background-size:25% 30%;background-repeat:no-repeat}" : ""));
await run(`K=60 linear + 6 rows x 8 cells, 8-term node sums`, full(8, "cells", 8, 6));
await run(`K=60 linear + 8 rows x 12 cells, constant node colours`, full(12, "cells").replace(/oklab\(calc\(var\(--L0\)[^)]*\) 0 0\/\.8\)/g, "#789c"));
// rows with no L params
await run(`K=60 linear + 8 rows x 12 cells, 12-term sums straight from 12 outer values (no row params)`, `@function --r(--y,--q0){result:linear-gradient(90deg,${Array.from({ length: 12 }, (_, i) => `oklab(calc(${Array.from({ length: 12 }, (_, u) => `var(--v${u})*${c(i * 13 + u)}`).join(" + ")}) 0 0/.8) ${i ? "0 " : ""}${i < 11 ? `${((i + 1) / 12 * 100).toFixed(3)}%` : ""}`.trim()).join(",")}) 0 var(--y)/100% 12.5% no-repeat}@function --q(--n1,--n2,--n3,--n4,${outer(60).join(",")}){result:${Array.from({ length: 8 }, (_, j) => `--r(${j * 14}%,1)`).join(",")},#789}`);
await close();
