// Probe 2: cost of one multiply-add term in different forms. One function, 12 typed values, 96 sums of T terms.
import { close, recalc, GIF } from "./recalc.mjs";
const N = 200;
let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const cells = Array.from({ length: N }, () => `<img class=w l="--q(${Math.floor(rnd() * 2 ** 40)})" src="${GIF}">`);
const rule = `[l]{background:attr(l type(*))}`;
const c = (i, d = 4) => (0.1 + ((i * 37) % 17) / 40 + 0.0001234).toFixed(d).replace(/^0/, "");
const vals = (scale, typed = true) => Array.from({ length: 12 }, (_, u) => `--v${u}${typed ? " <number>" : ""}:calc(mod(round(down,var(--n)/${3 ** u}),3)*${scale} + ${scale}*.123457)`);
async function run(name, css) {
	const t = await recalc(css + rule, cells, { reps: 6 });
	console.log(`${name.padEnd(78)} ${t.toFixed(0).padStart(6)} µs/el  (${css.length} B)`);
	return t;
}
const grad = (cols) => `linear-gradient(90deg,${cols.slice(0, 12).join(",")}),linear-gradient(${cols.slice(12, 24).join(",")}),linear-gradient(${cols.slice(24, 36).join(",")}),linear-gradient(${cols.slice(36, 48).join(",")}),linear-gradient(${cols.slice(48, 60).join(",")}),linear-gradient(${cols.slice(60, 72).join(",")}),linear-gradient(${cols.slice(72, 84).join(",")}),linear-gradient(${cols.slice(84, 96).join(",")})`;
const fn = (params, cols) => `@function --q(--n,${params.join(",")}){result:${grad(cols)}}`;
const sums = (T, term) => Array.from({ length: 96 }, (_, i) => `oklab(calc(${Array.from({ length: T }, (_, u) => term(u, i)).join(" + ")}) 0 0)`);
const base = await run("12 values, 96 constant colours", fn(vals(0.01), Array.from({ length: 96 }, () => "#789")));
for (const T of [1, 6, 12]) {
	await run(`T=${T}: var(--v)*const(4 digits)`, fn(vals(0.01), sums(T, (u, i) => `var(--v${u})*${c(i + u)}`)));
}
await run(`T=12: const*const (no var)`, fn(vals(0.01), sums(12, (u, i) => `.0123457*${c(i + u)}`)));
await run(`T=12: var(--v) only (no multiply)`, fn(vals(0.01), sums(12, (u) => `var(--v${u})`)));
await run(`T=12: var(--v)*const(2 digits)`, fn(vals(0.01), sums(12, (u, i) => `var(--v${u})*${c(i + u, 2)}`)));
await run(`T=12: integer-valued typed values (short serialisation) * const`, fn(vals(1).map((s) => s.replace(".123457", "0")), sums(12, (u, i) => `var(--v${u})*${c(i + u, 4)}`)));
await run(`T=12: untyped values`, fn(vals(0.01, false), sums(12, (u, i) => `var(--v${u})*${c(i + u)}`)));
// node sums as typed number params, then used once
{
	const p = [...vals(0.01), ...Array.from({ length: 96 }, (_, i) => `--N${i} <number>:calc(${Array.from({ length: 12 }, (_, u) => `var(--v${u})*${c(i + u)}`).join(" + ")})`)];
	await run(`T=12: node sums as typed <number> params`, fn(p, Array.from({ length: 96 }, (_, i) => `oklab(var(--N${i}) 0 0)`)));
	const pc = [...vals(0.01), ...Array.from({ length: 96 }, (_, i) => `--N${i} <color>:oklab(calc(${Array.from({ length: 12 }, (_, u) => `var(--v${u})*${c(i + u)}`).join(" + ")}) 0 0)`)];
	await run(`T=12: node colours as typed <color> params`, fn(pc, Array.from({ length: 96 }, (_, i) => `var(--N${i})`)));
}
// 96 extra typed params that are trivial (cost of a typed param itself)
await run(`96 trivial typed params (--N:calc(var(--v0) + .1)) used once`, fn([...vals(0.01), ...Array.from({ length: 96 }, (_, i) => `--N${i} <number>:calc(var(--v${i % 12}) + .1)`)], Array.from({ length: 96 }, (_, i) => `oklab(var(--N${i}) 0 0)`)));
// local variables instead of params
await run(`T=12: node sums as untyped locals in the body`, `@function --q(--n,${vals(0.01).join(",")}){${Array.from({ length: 96 }, (_, i) => `--N${i}:calc(${Array.from({ length: 12 }, (_, u) => `var(--v${u})*${c(i + u)}`).join(" + ")});`).join("")}result:${grad(Array.from({ length: 96 }, (_, i) => `oklab(var(--N${i}) 0 0)`))}}`);
await close();
