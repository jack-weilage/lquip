// Shared helpers for the fuzz checker: browser launch, CSS-expression probe, payload wrapping.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
export const { chromium } = require("playwright");
export const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

/**
 * Evaluates CSS expressions for many payloads in Chromium through the same route the decoders use:
 * an @function whose first parameter --n is untyped (token substitution of attr(l type(*)) or var(--lqip))
 * and whose other parameters are typed <number> defaults. Returns, per payload, the array of serialised numbers.
 *   exprs: CSS expressions (they may reference var(--n), var(--lqip), attr(l type(*)) or functions of preCss)
 *   carrier: "attr" (l="N") or "style" (style="--lqip:N");  preCss: a stylesheet to include first (the decoder itself)
 */
export async function probe(browser, exprs, payloads, { carrier = "attr", batch = 5000, raw = false, preCss = "" } = {}) {
	const params = exprs.map((e, i) => `--p${i} <number>:${e}`).join(",");
	const res = exprs.map((_, i) => `var(--p${i})`).join(" ");
	const arg = carrier === "attr" ? "attr(l type(*))" : "var(--lqip)";
	const sel = carrier === "attr" ? "[l]" : `[style*="--lqip:"]`;
	const css = `${preCss}@function --pf(--n,${params}){result:${res}}${sel}{--out:--pf(${arg})}`;
	const out = [];
	const page = await browser.newPage();
	for (let at = 0; at < payloads.length; at += batch) {
		const part = payloads.slice(at, at + batch);
		const html = part.map((p) => (carrier === "attr" ? `<img l="${p}">` : `<img style="--lqip:${p}">`)).join("");
		await page.setContent(`<!doctype html><style>${css}</style>${html}`);
		const got = await page.evaluate(() => [...document.images].map((el) => getComputedStyle(el).getPropertyValue("--out")));
		for (const g of got) out.push(raw ? g : g.trim().split(/\s+/).map(Number));
	}
	await page.close();
	return out;
}

/** Probes every field of a method (see methods.mjs) for the given payload strings. */
export function probeFields(browser, m, payloads, opts = {}) {
	return probe(browser, m.fields.map((f) => f.expr), payloads, { carrier: m.carrier, preCss: m.kind === "enc20" ? m.css : "", ...opts });
}
