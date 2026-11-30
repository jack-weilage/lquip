// Registry of the decoders under test: stylesheet, field layout, exact CSS field expressions, JS model.
import { configs } from "../../tclow/configs.mjs";
import { build } from "../../tclow/gen.mjs";
import { buildProg } from "../../critic/prog.mjs";
import * as enc20model from "../../enc20/model.mjs";

const count = (hay, needle) => hay.split(needle).length - 1;

export async function tclow(name) {
	const codec = await build(configs[name]);
	const top = codec.fields.length - 1;
	const fields = codec.fields.map((f, i) => {
		const expr = f.S === 1 ? `mod(var(--n),${f.m})` : i === top ? `round(down,var(--n)/${f.S})` : `mod(round(down,var(--n)/${f.S}),${f.m})`;
		if (count(codec.css, expr) !== 1) throw new Error(`${name}: ${expr} found ${count(codec.css, expr)} times`);
		// intended index of a payload (BigInt). The top field has no mod in the stylesheet.
		return { name: f.name, m: f.m, S: BigInt(f.S), expr, top: i === top, want: (N) => (i === top ? fdiv(N, BigInt(f.S)) : pmod(fdiv(N, BigInt(f.S)), BigInt(f.m))) };
	});
	return { id: `lab-tclow-${name}`, kind: "tclow", carrier: "attr", css: codec.css, total: BigInt(codec.total), fields, codec, render: (p, w, h) => codec.render(p, w, h), wrap: (p) => `l="${p}"`, modelUnpack: (p) => codec.unpack(p) };
}

export async function prog() {
	const P = await buildProg("p16");
	const fields = P.digits.map((d) => {
		const q = d.S === 1 ? "var(--n)" : `round(down,var(--n)/${d.S})`;
		const expr = `mod(${q}${d.c ? ` + ${d.c}` : ""},${d.r})`;
		if (count(P.css, expr) !== 1) throw new Error(`prog: ${expr} found ${count(P.css, expr)} times`);
		// the stylesheet computes (stored + centre) mod radix
		return { name: d.name, m: d.r, S: BigInt(d.S), expr, c: d.c, want: (N) => pmod(fdiv(N, BigInt(d.S)) + BigInt(d.c), BigInt(d.r)) };
	});
	return { id: "lab-critic-prog-p16-l15-f19", kind: "prog", carrier: "attr", css: P.css, total: BigInt(P.total), fields, P, render: (p, w, h) => P.render(p, w, h), wrap: (p) => `l="${p}"`, modelUnpack: (p) => P.unpackDigits(p).map((s, i) => (s + P.digits[i].c) % P.digits[i].r) };
}

/** enc20: the three stylesheets decode the same 20-bit integer v = N + 2^19. */
export async function enc20(which) {
	const m = await import(`../../../methods/lab-enc20-${which}.mjs`);
	const css = m.css;
	const carrier = which === "attr" ? "attr" : "style";
	const X = carrier === "attr" ? "attr(l type(*))" : "var(--lqip)";
	const names = ["ca", "cb", "cc", "cd", "ce", "cf", "ll", "aaa", "bbb"];
	const shifts = [18, 16, 14, 12, 10, 8, 6, 3, 0];
	const mods = [4, 4, 4, 4, 4, 4, 4, 8, 8];
	const fields = names.map((name, i) => {
		let expr;
		let via;
		if (which === "cast") {
			// shipped stylesheet: unregistered custom properties holding the expression
			expr = `var(--lqip-${name})`;
			if (count(css, `--lqip-${name}:`) !== 1) throw new Error(`cast: --lqip-${name} not found`);
			via = "prop";
		} else if (i < 6) {
			expr = `--b(${shifts[i]})`;
			if (count(css, `--g(${shifts[i]},`) !== 1) throw new Error(`${which}: --g(${shifts[i]} not found`);
			via = "fn";
		} else {
			expr = shifts[i] ? `mod(round(down,(${X} + 524288)/${2 ** shifts[i]}),${mods[i]})` : `mod((${X} + 524288),${mods[i]})`;
			if (count(css, expr) !== 1) throw new Error(`${which}: ${expr} found ${count(css, expr)} times`);
			via = "inline";
		}
		return { name, m: mods[i], S: BigInt(2 ** shifts[i]), expr, via, want: (N) => pmod(fdiv(N + 524288n, BigInt(2 ** shifts[i])), BigInt(mods[i])) };
	});
	return { id: `lab-enc20-${which}`, kind: "enc20", which, carrier, css, total: 2n ** 20n, offset: 524288n, fields, render: (p, w, h) => enc20model.render(p, w, h), wrap: (p) => (carrier === "attr" ? `l="${p}"` : `style="--lqip:${p}"`), modelUnpack: (p) => { const u = enc20model.unpack(p); return [...u.cells, u.ll, u.aaa, u.bbb]; } };
}

export async function all() {
	return [await tclow("sep-d6"), await tclow("dct-d8"), await tclow("dct-d10"), await tclow("dct-d16"), await prog(), await enc20("cast"), await enc20("fn"), await enc20("attr")];
}

/** floor division / positive modulo for possibly negative BigInt payloads (CSS round(down) and mod()). */
export function fdiv(a, b) { return a >= 0n || a % b === 0n ? a / b : a / b - 1n; }
export function pmod(a, b) { return ((a % b) + b) % b; }
