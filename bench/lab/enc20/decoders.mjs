// Format-compatible decoder stylesheets for the shipped 20-bit payload. Each one is meant to paint
// exactly what src/css/lqip-decoder.css paints for the same integer (checked by ident.mjs).
import { readFile } from "node:fs/promises";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

export const shipped = await readFile(new URL("../../../src/css/lqip-decoder.css", import.meta.url), "utf8");

/** Whitespace / name minification of the shipped decoder: the size a build step already gets. */
export function minify(css) {
	const names = { "--lqip-base-clr": "--z", "--lqip-stop10": "--s", "--lqip-stop20": "--t", "--lqip-stop30": "--u", "--lqip-stop40": "--v", "--lqip-ll": "--l", "--lqip-aaa": "--m", "--lqip-bbb": "--n" };
	for (const c of "abcdef") {
		names[`--lqip-c${c}-clr`] = `--${c.toUpperCase()}`;
		names[`--lqip-c${c}`] = `--${c}`;
	}
	let out = css;
	for (const key of Object.keys(names).sort((a, b) => b.length - a.length)) out = out.replaceAll(new RegExp(`${key}(?![a-z0-9-])`, "g"), names[key]);
	return out.replace(/\s+/g, " ").replace(/\s*([{};,])\s*/g, "$1").replace(/:\s+/g, ":").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").replace(/;}/g, "}").trim();
}
export const shippedMin = minify(shipped);

// ---------------------------------------------------------------------------------------------
// @function decoders.
//
//   --b(shift, modulus)  bit field of the payload: floor(N / 2^shift) mod modulus
//   --g(shift, position) one blob: the cell's grey with the shipped ten-stop alpha profile
//
// N is the payload expression: (var(--lqip) + 524288) for the style carrier.
const STYLE_N = "(var(--lqip) + 524288)";
const STYLE_SEL = `[style*="--lqip:"]`;
const POSITIONS = ["16.67% 25%", "50% 25%", "83.33% 25%", "16.67% 75%", "50% 75%", "83.33% 75%"];
const ALPHAS = [[0.98, 10], [0.92, 20], [0.82, 30], [0.68, 40], [0.32, 60], [0.18, 70], [0.08, 80], [0.02, 90]];
const num = (v) => String(v).replace(/^0\./, ".");

const bitFn = (n) => `@function --b(--d,--m:4){result:mod(round(down,${n}/pow(2,var(--d))),var(--m))}`;
const baseColor = `oklab(calc(--b(6)*.2 + .2) calc(--b(3,8)*.0875 - .35) calc(--b(0,8)*.0875 - .2625))`;
const layers = POSITIONS.map((p, i) => `--g(${18 - 2 * i},${p})`).join(",");

/** Smallest form: the grey is rebuilt by a helper at every stop (after bench/lab/newcss fnExactPow). */
function fnSmall(n, selector, baseLayer = `image(${baseColor})`) {
	return (
		bitFn(n) +
		`@function --a(--a:1){result:rgb(from hsl(0 0 calc(--b(var(--d))*20% + 20%)) r g b/var(--a))}` +
		`@function --g(--d,--p){result:radial-gradient(50% 75% at var(--p),--a(),${ALPHAS.map(([a, p]) => `--a(${num(a)})${p}%`).join(",")},#0000)}` +
		`${selector}{background:${layers},${baseLayer};background-blend-mode:hard-light}`
	);
}
/** Typed form: the grey is computed once per blob as a <color> local and reused by the stops. */
function fnTyped(n, selector, baseLayer = `image(${baseColor})`) {
	return (
		bitFn(n) +
		`@function --g(--d,--p,--c <color>:hsl(0 0 calc(--b(var(--d))*20% + 20%))){result:radial-gradient(50% 75% at var(--p),var(--c),${ALPHAS.map(([a, p]) => `rgb(from var(--c) r g b/${num(a)})${p}%`).join(",")},#0000)}` +
		`${selector}{background:${layers},${baseLayer};background-blend-mode:hard-light}`
	);
}

/** Variant: stops written as color(srgb v v v/a) from a typed <number> grey instead of relative colours. */
function fnColor(n, selector, baseLayer = `image(${baseColor})`) {
	const c = (a) => `color(srgb var(--v) var(--v) var(--v)${a === 1 ? "" : `/${num(a)}`})`;
	return (
		bitFn(n) +
		`@function --g(--d,--p,--v <number>:calc(--b(var(--d))*.2 + .2)){result:radial-gradient(50% 75% at var(--p),${c(1)},${ALPHAS.map(([a, p]) => `${c(a)}${p}%`).join(",")},#0000)}` +
		`${selector}{background:${layers},${baseLayer};background-blend-mode:hard-light}`
	);
}
/** Variant: the four possible stop lists are constants selected with if(style()). */
function fnIf(n, selector, baseLayer = `image(${baseColor})`) {
	const list = (q) => {
		const v = 0.2 + 0.2 * q;
		const c = (a) => `color(srgb ${num(+v.toFixed(1))} ${num(+v.toFixed(1))} ${num(+v.toFixed(1))}${a === 1 ? "" : `/${num(a)}`})`;
		return `${c(1)},${ALPHAS.map(([a, p]) => `${c(a)}${p}%`).join(",")},#0000`;
	};
	return (
		bitFn(n) +
		`@function --g(--d,--p,--q <number>:--b(var(--d))){result:radial-gradient(50% 75% at var(--p),if(style(--q:0):${list(0)};style(--q:1):${list(1)};style(--q:2):${list(2)};else:${list(3)}))}` +
		`${selector}{background:${layers},${baseLayer};background-blend-mode:hard-light}`
	);
}
export const fnC = fnColor(STYLE_N, STYLE_SEL);
export const fnI = fnIf(STYLE_N, STYLE_SEL);
/** The shipped decoder with its seven colour properties registered, so each is computed once. No new syntax. */
export const registered = ["ca", "cb", "cc", "cd", "ce", "cf", "base"].map((k) => `@property --lqip-${k}-clr{syntax:"<color>";inherits:false;initial-value:#000}`).join("");
export const shippedProp = registered + shipped;
export const shippedMinProp = ["A", "B", "C", "D", "E", "F", "z"].map((k) => `@property --${k}{syntax:"<color>";inherits:false;initial-value:#000}`).join("") + shippedMin;

// (a) same carrier: style="--lqip:N".
export const fn = fnSmall(STYLE_N, STYLE_SEL);
export const fnT = fnTyped(STYLE_N, STYLE_SEL);

// (a') with a fallback for engines without @function. The base colour is computed with plain calc()
// into --z, painted flat first, and the blobs are added inside @supports (background:--g(1)), which
// only engines that parse dashed functions in property values accept.
const plainBase = (n) => `oklab(calc(mod(round(down,${n}/64),4)*.2 + .2) calc(mod(round(down,${n}/8),8)*.0875 - .35) calc(mod(${n},8)*.0875 - .2625))`;
function withFlatFallback(n, selector, build = fnSmall) {
	const inner = build(n, selector, "image(var(--z))");
	return `${selector}{--z:${plainBase(n)};background:var(--z)}@supports (background:--g(1)){${inner}}`;
}
export const fnFlat = withFlatFallback(STYLE_N, STYLE_SEL);
export const fnFlatC = withFlatFallback(STYLE_N, STYLE_SEL, fnColor);
/**
 * Same idea without @supports: the function-based declaration is dropped at parse time where dashed
 * functions are unknown. It must not contain var() (a declaration with var() always parses, wins the
 * cascade and then computes to nothing), so the base colour is written out twice.
 */
export const fnCascade = fnSmall(STYLE_N, STYLE_SEL).replace(`${STYLE_SEL}{background:`, `${STYLE_SEL}{background:${plainBase(STYLE_N)};background:`);
/** The broken variant, kept to demonstrate the pitfall in ident.mjs. */
export const fnCascadeVar = fnSmall(STYLE_N, STYLE_SEL, "image(var(--z))").replace(`${STYLE_SEL}{background:`, `${STYLE_SEL}{--z:${plainBase(STYLE_N)};background:var(--z);background:`);
/** No regression anywhere: the whole shipped decoder for engines without @function. Larger than shipped. */
export const fnLegacy = `@supports not (background:--g(1)){${shippedMin}}@supports (background:--g(1)){${fn}}`;

// (b) attr() carrier: <img l="N"> with the same signed integer the library returns today.
const ATTR_N = "(attr(l type(*)) + 524288)";
export const fnAttr = fnSmall(ATTR_N, "[l]");
export const fnAttrC = fnColor(ATTR_N, "[l]");
export const fnAttrFlatC = withFlatFallback(ATTR_N, "[l]", fnColor);
/** Both carriers from one stylesheet: old markup keeps working, new markup is shorter. */
const DUAL_SEL = `${STYLE_SEL},[l]`;
export const fnDual = `[l]{--lqip:attr(l type(*))}` + fnSmall(STYLE_N, `:is(${DUAL_SEL})`);
export const fnDualC = `[l]{--lqip:attr(l type(*))}` + fnColor(STYLE_N, `:is(${DUAL_SEL})`);
export const fnDualFlatC = `[l]{--lqip:attr(l type(*))}` + withFlatFallback(STYLE_N, `:is(${DUAL_SEL})`, fnColor);
/** The shipped decoder, unchanged, plus one rule and a wider selector so that it also reads l="N". */
export const shippedDual = `[l]{--lqip:attr(l type(*))}` + shipped.replace(`[style*="--lqip:"]`, `[style*="--lqip:"],[l]`);
export const shippedMinDual = `[l]{--lqip:attr(l type(*))}` + shippedMin.replace(`[style*="--lqip:"]`, `[style*="--lqip:"],[l]`);

export const styleCarrier = (value) => ({ style: `--lqip:${value}` });
export const attrCarrier = (value) => ({ attrs: { l: String(value) } });

/** name -> { css, carrier ("style" | "attr") } for every candidate. */
export const candidates = {
	shippedMin: { css: shippedMin, carrier: "style" },
	shippedProp: { css: shippedProp, carrier: "style" },
	shippedMinProp: { css: shippedMinProp, carrier: "style" },
	fn: { css: fn, carrier: "style" },
	fnT: { css: fnT, carrier: "style" },
	fnC: { css: fnC, carrier: "style" },
	fnI: { css: fnI, carrier: "style" },
	fnFlat: { css: fnFlat, carrier: "style" },
	fnFlatC: { css: fnFlatC, carrier: "style" },
	fnCascade: { css: fnCascade, carrier: "style" },
	fnLegacy: { css: fnLegacy, carrier: "style" },
	fnAttr: { css: fnAttr, carrier: "attr" },
	fnAttrC: { css: fnAttrC, carrier: "attr" },
	fnAttrFlatC: { css: fnAttrFlatC, carrier: "attr" },
	fnDual: { css: fnDual, carrier: "attr" },
	fnDualC: { css: fnDualC, carrier: "attr" },
	"fnDualC (style carrier)": { css: fnDualC, carrier: "style" },
	fnDualFlatC: { css: fnDualFlatC, carrier: "attr" },
	"fnDualFlatC (style carrier)": { css: fnDualFlatC, carrier: "style" },
	shippedDual: { css: shippedDual, carrier: "attr" },
	"shippedDual (style carrier)": { css: shippedDual, carrier: "style" },
	shippedMinDual: { css: shippedMinDual, carrier: "attr" },
};

export function sizes(css) {
	const buffer = Buffer.from(css);
	return {
		raw: buffer.length,
		gzip: gzipSync(buffer, { level: 9 }).length,
		brotli: brotliCompressSync(buffer, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
	};
}
