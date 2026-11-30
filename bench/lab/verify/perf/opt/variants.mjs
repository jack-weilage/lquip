// Pixel-preserving rewrites of the lab-tclow-dct-d10 decoder (work on a copy; the method file is not touched).
import { readFileSync } from "node:fs";
export const orig = readFileSync(new URL("./d10-orig.css", import.meta.url), "utf8");

const XS = ["-75%", "-25%", "25%", "75%", "125%", "175%"];
const YS = ["-50%", "0%", "50%", "100%", "150%"];
const positions = YS.flatMap((y) => XS.map((x) => `${x} ${y}`)).join(",");

function split(css) {
	const r = css.match(/^@function --r\((.*?)\)\{result:(.*?)\}@function --d\(/s);
	const d = css.match(/@function --d\((.*?)\)\{result:(.*?)\}\[l\]\{(.*)\}$/s);
	if (!r || !d) throw new Error("unexpected stylesheet shape");
	return { rParams: r[1], rResult: r[2], dParams: d[1], dResult: d[2], rule: d[3] };
}
const p = split(orig);

/** V1: longhands instead of the `background` shorthand: constant background-position list, colour from a 3-field function. */
function longhands({ rParams, rResult, dParams, dResult }, { typedN = false } = {}) {
	// drop the per-layer positions from --r's result
	let res = rResult;
	for (const x of XS) res = res.replace(`#0000) ${x} var(--y)`, "#0000)");
	if (res.includes("var(--y)")) throw new Error("position left");
	const rP = rParams.replace(/^--y,/, "");
	let dRes = dResult.replace(/--r\([^,]+,/g, "--r(").replace(/,oklab\(var\(--c\) var\(--F\) var\(--v\)\)$/, "");
	if (dRes.includes("oklab")) throw new Error("colour left");
	const pick = (name) => dParams.match(new RegExp(`--${name} <number>:(.*?)(?=,--[A-Za-z] <number>:|$)`, "s"))[0];
	const n = typedN ? "--n <number>" : "--n";
	const dP = dParams.replace(/^--n/, n);
	const kParams = [n, pick("b"), pick("c"), pick("E"), pick("F"), pick("u"), pick("v")].join(",");
	return `@function --r(${rP}){result:${res}}@function --d(${dP}){result:${dRes}}@function --k(${kParams}){result:oklab(var(--c) var(--F) var(--v))}[l]{background-image:--d(attr(l type(*)));background-color:--k(attr(l type(*)));background-position:${positions};background-size:66.6667% 60%;background-repeat:no-repeat}`;
}
export const v1 = longhands(p);
/** V1n: V1 + the payload parameter typed as <number> (one attr() evaluation instead of one per field). BREAKS PIXELS. */
export const v1n = longhands(p, { typedN: true });
/** V0n: original with only --n typed. BREAKS PIXELS (kept to document why the authors left --n untyped). */
export const v0n = orig.replace("@function --d(--n,", "@function --d(--n <number>,");

/** V2: V1 + no pass-through locals in --r (L4, A0 read --D, --F directly) and A/B hoisted into one untyped token pair. */
export const v2 = (() => {
	let css = v1;
	css = css.replace(",--L4 <number>:calc(var(--D))", "").replaceAll("var(--L4)", "var(--D)");
	css = css.replace(",--A0 <number>:calc(var(--F))", "").replaceAll("var(--A0)", "var(--F)");
	return css;
})();

/** V3: V2 with the 6 row values as one untyped "a b" tail (--ab) so each blob substitutes one token run less. */
export const v3 = (() => {
	let css = v2;
	css = css.replace(/(--B0 <number>:calc\(var\(--v\) \+ var\(--H\)\*var\(--q1\)\))\)\{result:/, "$1,--ab:var(--F) var(--B0)){result:");
	css = css.replaceAll("var(--F) var(--B0))", "var(--ab))").replace("--ab:var(--ab))", "--ab:var(--F) var(--B0))");
	return css;
})();

/**
 * V4: registered @property numbers on the element instead of typed function defaults (the authors' untested idea):
 * the 30 dequantised values become registered <number> custom properties declared in the [l] rule, the row function reads them.
 */
export const v4 = (() => {
	const { rParams, rResult, dParams, dResult } = p;
	const locals = [...dParams.matchAll(/--([A-Za-z]) <number>:(.*?)(?=,--[A-Za-z] <number>:|$)/gs)].map((m) => [m[1], m[2]]);
	const ren = (s) => s.replace(/var\(--([A-Za-z])\)/g, (_, k) => (k === "n" ? "var(--n)" : `var(--_${k})`));
	const props = locals.map(([k]) => `@property --_${k}{syntax:"<number>";inherits:false;initial-value:0}`).join("");
	const decls = locals.map(([k, v]) => `--_${k}:${ren(v)}`).join(";");
	let res = rResult;
	for (const x of XS) res = res.replace(`#0000) ${x} var(--y)`, "#0000)");
	const rP = ren(rParams.replace(/^--y,/, ""));
	const dRes = dResult.replace(/--r\([^,]+,/g, "--r(").replace(/,oklab\(var\(--c\) var\(--F\) var\(--v\)\)$/, "");
	return `${props}@function --r(${rP}){result:${ren(res).replace(/var\(--_(L\d|A0|B0|q\d)\)/g, "var(--$1)")}}[l]{--n:attr(l type(*));${decls};background-image:${dRes};background-color:oklab(var(--_c) var(--_F) var(--_v));background-position:${positions};background-size:66.6667% 60%;background-repeat:no-repeat}`;
})();

export const variants = { orig, v0n, v1n, v1, v2, v3, v4 };
if (import.meta.main) for (const [k, v] of Object.entries(variants)) console.log(k, v.length, "bytes\n", k === "orig" ? "" : `${v.slice(0, 300)} ... ${v.slice(-700)}\n`);

// Ablations (NOT decoders: they paint nothing) to see where the recalc time goes.
/** fnOnly: the whole function tree is evaluated but its result lands in an unused custom property (no background parse / fill layers). */
export const fnOnly = orig.replace(/\[l\]\{.*\}$/, "[l]{--x:--d(attr(l type(*)))}");
/** dequant: only the 30 typed dequantisation locals of --d are evaluated (result: one number). */
export const dequant = orig.replace(/\{result:--r\(-50%.*?\}\[l\]\{.*\}$/, "{result:var(--c)}[l]{--x:--d(attr(l type(*)))}");
/** rows: dequantisation + the five row calls with their typed locals, but each row returns one number instead of six gradients. */
export const rows = orig.replace(/\)\{result:radial-gradient.*?\}@function --d/, "){result:var(--L0)}@function --d").replace(/\[l\]\{.*\}$/, "[l]{--x:--d(attr(l type(*)))}");
variants.fnOnly = fnOnly;
variants.dequant = dequant;
variants.rows = rows;
