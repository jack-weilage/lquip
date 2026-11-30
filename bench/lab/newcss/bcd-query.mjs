// Usage: bun bcd-query.mjs <path-to-@mdn/browser-compat-data data.json> — prints Chrome/Firefox/Safari support for LQIP-relevant CSS features.
import { readFileSync } from "node:fs";
const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
console.log("BCD", data.__meta.version, data.__meta.timestamp);
const paths = {
	"@function": "css.at-rules.function",
	"if()": "css.types.if",
	"if() style()": "css.types.if.style",
	"attr() type()": "css.types.attr.type_function",
	"attr() fallback": "css.types.attr.fallback",
	"sibling-index()": "css.types.sibling-index",
	"sibling-count()": "css.types.sibling-count",
	"random()": "css.types.random",
	"progress()": "css.types.progress",
	"calc-size()": "css.types.calc-size",
	"interpolate-size": "css.properties.interpolate-size",
	"field-sizing": "css.properties.field-sizing",
	"round()": "css.types.round",
	"mod()": "css.types.mod",
	"rem()": "css.types.rem",
	"pow()": "css.types.pow",
	"sqrt()": "css.types.sqrt",
	"hypot()": "css.types.hypot",
	"log()": "css.types.log",
	"exp()": "css.types.exp",
	"sin()": "css.types.sin",
	"atan2()": "css.types.atan2",
	"abs()": "css.types.abs",
	"sign()": "css.types.sign",
	"@property": "css.at-rules.property",
	"relative colors (rgb from)": "css.types.color.rgb.relative_syntax",
	"relative colors (oklab from)": "css.types.color.oklab.relative_syntax",
	"color-mix()": "css.types.color.color-mix",
	"contrast-color()": "css.types.color.contrast-color",
	"oklab()": "css.types.color.oklab",
	"gradient interpolation color space (linear)": "css.types.gradient.linear-gradient.interpolation_color_space",
	"gradient hue interpolation": "css.types.gradient.linear-gradient.hue_interpolation_method",
	"gradient double-position": "css.types.gradient.linear-gradient.doubleposition",
	"gradient interpolation hints": "css.types.gradient.linear-gradient.interpolation_hints",
	"conic-gradient": "css.types.gradient.conic-gradient",
	"image()": "css.types.image.image",
	"image-set()": "css.types.image.image-set",
	"cross-fade()": "css.types.image.cross-fade",
	"element()": "css.types.image.element",
	"paint()": "css.types.image.paint",
	"shape()": "css.types.basic-shape.shape",
	"corner-shape": "css.properties.corner-shape",
	"border-shape": "css.properties.border-shape",
	"mask-composite": "css.properties.mask-composite",
	"mask-mode": "css.properties.mask-mode",
	"background-clip: border-area": "css.properties.background-clip.border-area",
	"background-blend-mode": "css.properties.background-blend-mode",
	"mix-blend-mode plus-lighter": "css.properties.mix-blend-mode.plus-lighter",
	"backdrop-filter": "css.properties.backdrop-filter",
	"@container style() custom props": "css.at-rules.container.style_queries_for_custom_properties",
	"@container style() range": "css.at-rules.container.style_queries_range_syntax",
	":has()": "css.selectors.has",
	"nesting (&)": "css.selectors.nesting",
	"@scope": "css.at-rules.scope",
	"@starting-style": "css.at-rules.starting-style",
	"@mixin": "css.at-rules.mixin",
	"inherit()": "css.types.inherit",
	"anchor()": "css.types.anchor",
	"view-transition-name": "css.properties.view-transition-name",
	"animation-timeline": "css.properties.animation-timeline",
	"light-dark()": "css.types.color.light-dark",
	"dynamic-range-limit": "css.properties.dynamic-range-limit",
};
const get = (p) => p.split(".").reduce((o, k) => o?.[k], data);
const fmt = (s) => {
	if (!s) return "?";
	const e = Array.isArray(s) ? s[0] : s;
	let v = e.version_added;
	if (v === false) return "no";
	if (v === true) return "yes";
	if (e.flags) v += "(flag)";
	if (e.prefix) v += `(${e.prefix})`;
	if (e.partial_implementation) v += "(partial)";
	if (e.version_removed) v += `-rm${e.version_removed}`;
	return String(v);
};
console.log("feature".padEnd(46) + "chrome".padEnd(16) + "firefox".padEnd(16) + "safari".padEnd(16) + "status");
for (const [name, p] of Object.entries(paths)) {
	const n = get(p);
	if (!n?.__compat) {
		// list sub-keys of the parent to help find the right path
		const parent = get(p.split(".").slice(0, -1).join("."));
		console.log(name.padEnd(46) + "NOT IN BCD  (siblings: " + (parent ? Object.keys(parent).filter((k) => k !== "__compat").slice(0, 14).join(",") : "no parent") + ")");
		continue;
	}
	const s = n.__compat.support, st = n.__compat.status ?? {};
	console.log(name.padEnd(46) + fmt(s.chrome).padEnd(16) + fmt(s.firefox).padEnd(16) + fmt(s.safari).padEnd(16) + (st.experimental ? "experimental " : "") + (st.standard_track ? "" : "non-standard ") + (st.deprecated ? "deprecated" : ""));
}
