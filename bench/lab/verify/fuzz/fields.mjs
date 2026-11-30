// Check 1: does every field decode to the intended index in Chromium, on payloads built to sit on precision edges?
//   bun fields.mjs [--quick]
import { writeFileSync } from "node:fs";
import { chromium, probeFields } from "./lib.mjs";
import { all } from "./methods.mjs";

const quick = process.argv.includes("--quick");
let seed = 987654321n;
const rnd64 = () => { seed = (seed * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n); return seed >> 11n; }; // 53 bits
const rndBelow = (n) => rnd64() % n;
const T53 = 2n ** 53n;

function payloadsFor(m) {
	const list = new Map(); // payload (BigInt) -> class tag (first wins)
	const add = (N, tag) => { if (!list.has(N)) list.set(N, tag); };
	const lo = m.kind === "enc20" ? -524288n : 0n;
	const hi = m.kind === "enc20" ? 524287n : m.total - 1n; // largest payload an encoder can emit
	const off = m.kind === "enc20" ? 524288n : 0n;
	// B. extremes
	for (const [N, tag] of [[lo, "min"], [lo + 1n, "min+1"], [hi - 1n, "cap-2"], [hi, "all-max (cap-1)"], [hi + 1n, "cap"], [hi + 2n, "cap+1"], [lo - 1n, "min-1"], [T53 - 2n, "2^53-2"], [T53 - 1n, "2^53-1"], [T53, "2^53"], [T53 + 1n, "2^53+1"], [T53 + 2n, "2^53+2"], [T53 + 3n, "2^53+3"], [2n * T53 - 1n, "2^54-1"], [2n * T53 + 1n, "2^54+1"]]) add(N, tag);
	for (let d = 1n; d <= 17n; d++) for (const e of [-1n, 0n, 1n]) add(10n ** d + e, `10^${d}${e < 0n ? "-1" : e > 0n ? "+1" : ""}`);
	for (let j = 1n; j <= 54n; j++) for (const e of [-1n, 0n, 1n]) add(2n ** j + e, `2^${j}${e < 0n ? "-1" : e > 0n ? "+1" : ""}`);
	// A. multiples of every place value, and their neighbours
	for (const f of m.fields) {
		if (f.S === 1n) continue;
		const kmax = (hi + off) / f.S + 1n; // k = kmax gives the first multiple at or above the cap
		const ks = new Set();
		const limit = quick ? 2000n : 12000n;
		if (kmax <= 3n * limit) for (let k = 0n; k <= kmax; k++) ks.add(k);
		else {
			for (let k = 0n; k < limit; k++) { ks.add(k); ks.add(kmax - k); ks.add(rndBelow(kmax)); }
		}
		for (const k of ks) for (const e of [-1n, 0n, 1n]) add(k * f.S + e - off, `${f.name}: k*S${e < 0n ? "-1" : e > 0n ? "+1" : ""}`);
	}
	// E. corner payloads: every field at 0 or at its maximum
	for (let i = 0; i < (quick ? 500 : 5000); i++) {
		let N = 0n;
		const bits = rnd64();
		m.fields.forEach((f, j) => { if ((bits >> BigInt(j)) & 1n) N += BigInt(f.m - 1) * f.S; });
		add(N - off, "corner (fields at 0 or max)");
	}
	// C. uniform random over the encoder's range
	for (let i = 0; i < (quick ? 20000 : 300000); i++) add(lo + rndBelow(hi - lo + 1n), "random in range");
	return { list, lo, hi };
}

const browser = await chromium.launch();
const report = [];
for (const m of await all()) {
	const t0 = performance.now();
	const { list, lo, hi } = payloadsFor(m);
	const exhaustive = !quick && hi - lo + 1n <= 2n ** 20n;
	if (exhaustive) for (let N = lo; N <= hi; N++) if (!list.has(N)) list.set(N, "exhaustive");
	const payloads = [...list.keys()];
	const got = await probeFields(browser, m, payloads.map(String));
	const classes = new Map();
	let inRange = 0;
	let inRangeBad = 0;
	let modelBad = 0;
	const examples = [];
	payloads.forEach((N, i) => {
		const tag = list.get(N);
		const want = m.fields.map((f) => Number(f.want(N)));
		// typed <number> values are re-serialised with 6 significant digits, so huge top-field values (far out of range) are compared at that precision
		const same = (g, w) => g === w || (Math.abs(w) >= 1e6 && g === Number(w.toPrecision(6)));
		const wrong = m.fields.map((f, j) => (same(got[i][j], want[j]) ? null : `${f.name}: got ${got[i][j]} want ${want[j]}`)).filter(Boolean);
		const emit = N >= lo && N <= hi;
		const c = classes.get(tag) ?? { n: 0, bad: 0, badInRange: 0, examples: [] };
		c.n++;
		if (emit) inRange++;
		if (wrong.length) {
			c.bad++;
			if (emit) { c.badInRange++; inRangeBad++; }
			if (c.examples.length < 3) c.examples.push({ payload: String(N), wrong });
			if (examples.length < 40) examples.push({ payload: String(N), tag, emit, wrong });
		}
		// the JS model's own unpack (float) against the exact intent, where an encoder could emit the payload
		if (emit) { const mu = m.modelUnpack(Number(N)); if (mu.some((v, j) => v !== want[j])) modelBad++; }
		classes.set(tag, c);
	});
	const bad = [...classes.entries()].filter(([, c]) => c.bad);
	console.log(`\n${m.id}: ${payloads.length} payloads${exhaustive ? " (EXHAUSTIVE over the encoder range)" : ""}, ${inRange} in the encoder range [${lo}, ${hi}] -> ${inRangeBad} decode wrongly; JS model unpack wrong on ${modelBad}; ${((performance.now() - t0) / 1000).toFixed(1)} s`);
	for (const [tag, c] of bad) console.log(`   class "${tag}": ${c.bad}/${c.n} wrong (${c.badInRange} in range), e.g. ${c.examples.map((e) => `${e.payload} [${e.wrong.slice(0, 3).join("; ")}${e.wrong.length > 3 ? `; +${e.wrong.length - 3} more` : ""}]`).join(" | ")}`);
	report.push({ id: m.id, payloads: payloads.length, exhaustive, inRange, inRangeBad, modelBad, classes: Object.fromEntries([...classes.entries()].map(([k, c]) => [k, c])) });
}
await browser.close();
writeFileSync(new URL(quick ? "./out-fields-quick.json" : "./out-fields.json", import.meta.url), JSON.stringify(report, null, 1));
