// Where do the stylesheet bytes and the style-recalc time of a tchigh decoder go?
//   bun bench/lab/verify/tchigh-report/cost.mjs [config ...]
// a) stylesheet anatomy: raw bytes and stand-alone brotli-11 bytes of the strip function (first transform as typed
//    parameters, mirror half-sums, the gradient with one oklab() per node), the outer function's parameters (unpack +
//    dequantise, one per field), its result (one strip call per row with the row's cosine constants) and the rule
//    (background-size, constant SVG filter data: URL).
// b) recalc (CDP RecalcStyleDuration, 200 elements, best of 5, random payloads) of the full decoder and of the
//    generator's debug variants: noresult (constant result: call + argument only), useall (every dequantised value
//    used once, no strips), constnodes (strip calls and gradient layers with constant colours), lumaonly, full.
import { brotliCompressSync, constants } from "node:zlib";
import { configs } from "../../tchigh/configs.mjs";
import { build } from "../../tchigh/gen.mjs";
import { GIF, close, recalc } from "../../tchigh/probes/recalc.mjs";
const br = (s) => brotliCompressSync(Buffer.from(s), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
const names = process.argv.slice(2).filter((a) => configs[a]);
const N = 200;
const flat = await recalc("", Array.from({ length: N }, () => `<img class=w style="background:#789" src="${GIF}">`), { reps: 5 });
console.log(`flat reference ${flat.toFixed(1)} µs/el`);
for (const name of names.length ? names : ["s96-n8x6", "s129-n10x7", "s149-n12x8", "f265-n12x8", "pcm126-n8x6-q4", "pcm170-n10x7-q4"]) {
	const codec = await build(configs[name]);
	const css = codec.css;
	// ---- a) anatomy ------------------------------------------------------------------------------
	const iOuter = css.indexOf("@function --", 5);
	const iResult = css.indexOf("){result:", iOuter);
	const iRule = css.indexOf("}[l]{", iResult) + 1;
	const strip = css.slice(0, iOuter);
	const stripResultAt = strip.indexOf("){result:");
	const parts = {
		"strip function: parameters (first transform, mirror half-sums)": strip.slice(0, stripResultAt),
		"strip function: result (gradient, per-node colour sums)": strip.slice(stripResultAt),
		"outer function: parameters (unpack + dequantise)": css.slice(iOuter, iResult),
		"outer function: result (strip calls + cosine constants)": css.slice(iResult, iRule),
		"rule (background-size, filter data: URL)": css.slice(iRule),
	};
	console.log(`\n${name}: ${codec.bits.toFixed(1)} bits, ${codec.fields.length} fields, ${codec.comps.length} coded cosine terms, ${codec.cfg.nodes.join("x")} nodes; stylesheet ${css.length} B raw, ${br(css)} B brotli-11`);
	for (const [k, v] of Object.entries(parts)) console.log(`  ${k.padEnd(64)} ${String(v.length).padStart(6)} B raw  ${String(br(v)).padStart(5)} B brotli alone`);
	const withoutFilter = css.replace(/;filter:url\('[^']*'\)/, "");
	console.log(`  stylesheet without the filter declaration: ${withoutFilter.length} B raw, ${br(withoutFilter)} B brotli (filter costs ${br(css) - br(withoutFilter)} B brotli)`);
	// ---- b) recalc -------------------------------------------------------------------------------
	let seed = 99;
	const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
	const cells = Array.from({ length: N }, () => `<img class=w l="${codec.wrap(codec.fields.map((f) => Math.floor(rnd() * f.m))).attrs.l}" src="${GIF}">`);
	const t = {};
	for (const dbg of ["full", "noresult", "useall", "constnodes", "lumaonly"]) {
		const c = dbg === "full" ? codec : await build({ ...configs[name], dbg });
		t[dbg] = (await recalc(c.css, cells, { reps: 5 })) - flat;
	}
	t.full2 = (await recalc(codec.css, cells, { reps: 5 })) - flat;
	t.nofilter = (await recalc(withoutFilter, cells, { reps: 5 })) - flat;
	console.log(`  recalc µs/el over flat: full ${t.full.toFixed(0)} (repeat ${t.full2.toFixed(0)}, without filter ${t.nofilter.toFixed(0)}) | noresult ${t.noresult.toFixed(0)} | useall ${t.useall.toFixed(0)} | constnodes ${t.constnodes.toFixed(0)} | lumaonly ${t.lumaonly.toFixed(0)}`);
	console.log(`  => call + arguments ${t.noresult.toFixed(0)}; unpack + dequantise ${codec.fields.length} fields ${(t.useall - t.noresult).toFixed(0)}; strip calls, first transform and gradient layers ${(t.constnodes - t.noresult).toFixed(0)}${" "}(includes the fields it pulls in); per-node colours ${(t.full - t.constnodes).toFixed(0)} (${((t.full - t.constnodes) / (codec.cfg.nodes[0] * codec.cfg.nodes[1])).toFixed(1)} per node), of which chroma ${(t.full - t.lumaonly).toFixed(0)}`);
}
await close();
