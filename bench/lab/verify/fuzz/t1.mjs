import { chromium, probeFields } from "./lib.mjs";
import { all } from "./methods.mjs";
const b = await chromium.launch();
for (const m of await all()) {
	const ps = m.kind === "enc20" ? [-524288n, -1n, 0n, 1n, 524287n, 123456n] : [0n, 1n, m.total - 1n, m.total / 3n];
	const t0 = performance.now();
	const got = await probeFields(b, m, ps.map(String));
	console.log(m.id, (performance.now() - t0).toFixed(0), "ms");
	ps.forEach((p, i) => { const want = m.fields.map((f) => Number(f.want(p))); console.log("  ", String(p), JSON.stringify(got[i]) === JSON.stringify(want) ? "ok" : `MISMATCH got ${got[i]} want ${want}`, "model", JSON.stringify(m.modelUnpack(Number(p))) === JSON.stringify(want) ? "ok" : "MODEL MISMATCH"); });
}
// speed
const ms = await all();
const m = ms[0];
const ps = Array.from({ length: 20000 }, (_, i) => String(i));
const t0 = performance.now();
await probeFields(b, m, ps);
console.log("20000 payloads sep-d6:", (performance.now() - t0).toFixed(0), "ms");
const m3 = ms[3];
const t1 = performance.now();
await probeFields(b, m3, ps);
console.log("20000 payloads dct-d16:", (performance.now() - t1).toFixed(0), "ms");
await b.close();
