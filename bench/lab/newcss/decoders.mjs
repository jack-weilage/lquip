// Decoder variants for the shipped 20-bit payload. All must render pixel-identically to src/css/lqip-decoder.css.
import { readFile } from "node:fs/promises";
export const shipped = await readFile(new URL("../../../src/css/lqip-decoder.css", import.meta.url), "utf8");

// A. control: the shipped decoder, mechanically minified (no new CSS features, same structure).
export function minifyShipped(css) {
	const names = { "--lqip-base-clr": "--z", "--lqip-stop10": "--s", "--lqip-stop20": "--t", "--lqip-stop30": "--u", "--lqip-stop40": "--v" };
	for (const c of "abcdef") { names[`--lqip-c${c}-clr`] = `--${c.toUpperCase()}`; names[`--lqip-c${c}`] = `--${c}`; }
	names["--lqip-ll"] = "--l"; names["--lqip-aaa"] = "--m"; names["--lqip-bbb"] = "--n";
	let out = css;
	for (const k of Object.keys(names).sort((a, b) => b.length - a.length)) out = out.replaceAll(new RegExp(k.replace(/-/g, "\\-") + "(?![a-z0-9-])", "g"), names[k]);
	return out
		.replace(/\s+/g, " ")
		.replace(/\s*([{};,])\s*/g, "$1")
		.replace(/:\s+/g, ":")
		.replace(/\(\s+/g, "(")
		.replace(/\s+\)/g, ")")
		.replace(/;}/g, "}")
		.trim();
}
export const minified = minifyShipped(shipped);

// B. @function, straightforward: same structure, same carrier, one function per repeated idea.
export const fnPlain =
	`@function --b(--d,--m:4){result:mod(round(down,(var(--lqip) + 524288)/var(--d)),var(--m))}` +
	`@function --g(--d,--p){--c:hsl(0 0% calc(--b(var(--d))/3*60% + 20%));result:radial-gradient(50% 75% at var(--p),var(--c),` +
	[[98, 10], [92, 20], [82, 30], [68, 40], [32, 60], [18, 70], [8, 80], [2, 90]].map(([a, p]) => `rgb(from var(--c) r g b/${a}%) ${p}%`).join(",") +
	`,transparent)}` +
	`[style*="--lqip:"]{background-blend-mode:hard-light,hard-light,hard-light,hard-light,hard-light,hard-light,normal;background-image:` +
	`--g(262144,16.67% 25%),--g(65536,50% 25%),--g(16384,83.33% 25%),--g(4096,16.67% 75%),--g(1024,50% 75%),--g(256,83.33% 75%),` +
	`linear-gradient(0deg,oklab(calc(--b(64)/3*.6 + .2) calc(--b(8,8)/8*.7 - .35) calc((--b(1,8) + 1)/8*.7 - .35)) 0 0)}`;

// C. golfed @function: background shorthand + colour layer, nested alpha helper, implicit stop positions.
const tail = (sel, n) =>
	`${sel}{background:--g(262144,16.67% 25%),--g(65536,50% 25%),--g(16384,83.33% 25%),--g(4096,16.67% 75%),--g(1024,50% 75%),--g(256,83.33% 75%)` +
	`oklab(calc(--b(64)*.2 + .2) calc(--b(8,8)*.0875 - .35) calc(--b(1,8)*.0875 - .2625));background-blend-mode:hard-light}`;
const body = (n) =>
	`@function --b(--d,--m:4){result:mod(round(down,${n}/var(--d)),var(--m))}` +
	`@function --a(--a){result:hsl(0 0 calc(--b(var(--d))*20% + 20%)/var(--a))}` +
	`@function --g(--d,--p){result:radial-gradient(50% 75% at var(--p),--a(1),--a(.98),--a(.92),--a(.82),--a(.68),--a(.5),--a(.32),--a(.18),--a(.08),--a(.02),#0000)}`;
export const fnGolf = body("(var(--lqip) + 524288)") + tail(`[style*="--lqip:"]`);

// C2. same as C but keeping the explicit stop positions and rgb(from) alpha (most conservative golf).
export const fnSafe =
	`@function --b(--d,--m:4){result:mod(round(down,(var(--lqip) + 524288)/var(--d)),var(--m))}` +
	`@function --a(--a){result:rgb(from var(--c) r g b/var(--a))}` +
	`@function --g(--d,--p){--c:hsl(0 0 calc(--b(var(--d))*20% + 20%));result:radial-gradient(50% 75% at var(--p),var(--c),--a(.98)10%,--a(.92)20%,--a(.82)30%,--a(.68)40%,--a(.32)60%,--a(.18)70%,--a(.08)80%,--a(.02)90%,#0000)}` +
	tail(`[style*="--lqip:"]`);

// D. golfed + typed attr() carrier: <img q="N"> (unsigned, no offset needed).
export const fnAttr = body("attr(q type(*))") + tail(`[q]`);

// E. smallest PIXEL-IDENTICAL decoder found: explicit stop positions, rgb(from) alpha (float, not 8-bit), base as an image layer.
const L = `--g(262144,16.67% 25%),--g(65536,50% 25%),--g(16384,83.33% 25%),--g(4096,16.67% 75%),--g(1024,50% 75%),--g(256,83.33% 75%)`;
const BASE = (b = "--b") => `oklab(calc(${b}(64)*.2 + .2) calc(${b}(8,8)*.0875 - .35) calc(${b}(1,8)*.0875 - .2625))`;
const exact = (n, sel, baseLayer = (c) => `image(${c})`) =>
	`@function --b(--d,--m:4){result:mod(round(down,${n}/var(--d)),var(--m))}` +
	`@function --a(--a:1){result:rgb(from hsl(0 0 calc(--b(var(--d))*20% + 20%)) r g b/var(--a))}` +
	`@function --g(--d,--p){result:radial-gradient(50% 75% at var(--p),--a(),--a(.98)10%,--a(.92)20%,--a(.82)30%,--a(.68)40%,--a(.32)60%,--a(.18)70%,--a(.08)80%,--a(.02)90%,#0000)}` +
	`${sel}{background:${L},${baseLayer(BASE())};background-blend-mode:hard-light}`;
export const fnExact = exact("(var(--lqip) + 524288)", `[style*="--lqip:"]`);
// E2. same but without image(): conic-gradient(c 0 0) as the opaque base layer (portable to every engine with gradients).
export const fnExactConic = exact("(var(--lqip) + 524288)", `[style*="--lqip:"]`, (c) => `conic-gradient(${c} 0 0)`);
// E3. pixel-identical + attr carrier.
export const fnExactAttr = exact("attr(q type(*))", `[q]`);

// F. exponent-argument golf of E (shifts passed as log2, pow(2,s) inside): still pixel-identical?
const exactPow = (n, sel, baseLayer = (c) => `image(${c})`) =>
	`@function --b(--d,--m:4){result:mod(round(down,${n}/pow(2,var(--d))),var(--m))}` +
	`@function --a(--a:1){result:rgb(from hsl(0 0 calc(--b(var(--d))*20% + 20%)) r g b/var(--a))}` +
	`@function --g(--d,--p){result:radial-gradient(50% 75% at var(--p),--a(),--a(.98)10%,--a(.92)20%,--a(.82)30%,--a(.68)40%,--a(.32)60%,--a(.18)70%,--a(.08)80%,--a(.02)90%,#0000)}` +
	`${sel}{background:--g(18,16.67% 25%),--g(16,50% 25%),--g(14,83.33% 25%),--g(12,16.67% 75%),--g(10,50% 75%),--g(8,83.33% 75%),${baseLayer(`oklab(calc(--b(6)*.2 + .2) calc(--b(3,8)*.0875 - .35) calc(--b(0,8)*.0875 - .2625))`)};background-blend-mode:hard-light}`;
export const fnExactPow = exactPow("(var(--lqip) + 524288)", `[style*="--lqip:"]`);
export const fnExactPowAttr = exactPow("attr(q type(*))", `[q]`);

// G. progressive enhancement: engines without @function drop the second `background` declaration at parse time
//    (unknown function token) and keep the flat Oklab base colour; engines with it get the full placeholder.
const N = "(var(--lqip) + 524288)";
export const fnPortable =
	exact(N, `[style*="--lqip:"]`, (c) => `conic-gradient(${c} 0 0)`).replace(
		`{background:`,
		`{background:oklab(calc(mod(round(down,${N}/64),4)*.2 + .2) calc(mod(round(down,${N}/8),8)*.0875 - .35) calc(mod(${N},8)*.0875 - .2625));background:`,
	);
