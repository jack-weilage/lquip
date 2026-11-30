// Check 1b: the REAL stylesheets (not the probe) on edge payloads: full renders against the JS model, with a per-field
// test. For a payload N and a field f, D = browser - model(N) is projected on the change that a one-step error in f
// would cause: alpha = <D, model(N with f +-1) - model(N)> / |...|^2. alpha ~ 0: decoded as intended; ~1: off by one.
//   bun edgerender.mjs -> out-edgerender.json
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { chromium, GIF } from "./lib.mjs";
import { all, fdiv, pmod } from "./methods.mjs";

const W = 96;
const H = 64;
const CELL = 100;
const COLS = 16;
let seed = 4242n;
const rnd = (n) => { seed = (seed * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n); return (seed >> 11n) % n; };

const browser = await chromium.launch();
const report = [];
for (const m of await all()) {
	const off = m.kind === "enc20" ? 524288n : 0n;
	const lo = -off;
	const hi = m.total - 1n - off;
	const tests = []; // { N, f, tag }
	const seen = new Set();
	const add = (N, f, tag) => { if (N < lo || N > hi) return; const key = `${N}/${f}`; if (seen.has(key)) return; seen.add(key); tests.push({ N, f, tag }); };
	m.fields.forEach((fld, f) => {
		const kmax = (hi + off) / fld.S;
		const ks = [1n, 2n, 3n, kmax / 2n, kmax - 1n, kmax, kmax + 1n];
		for (let i = 0; i < 4; i++) ks.push(1n + rnd(kmax));
		for (const k of ks) for (const e of [-1n, 0n, 1n]) add(k * fld.S + e - off, f, `k*S${e < 0n ? "-1" : e > 0n ? "+1" : ""}`);
		add(hi, f, "all-max");
		add(lo, f, "min");
	});
	const payloads = [...new Set(tests.map((t) => t.N))];
	const index = new Map(payloads.map((N, i) => [N, i]));
	const rows = Math.ceil(payloads.length / COLS);
	const page = await browser.newPage({ viewport: { width: COLS * CELL, height: Math.min(rows, 80) * CELL }, deviceScaleFactor: 1 });
	// several pages of at most 80 rows
	const shots = [];
	for (let at = 0; at < payloads.length; at += COLS * 80) {
		const part = payloads.slice(at, at + COLS * 80);
		const html = part.map((N, i) => { const pos = `position:absolute;left:${(i % COLS) * CELL}px;top:${Math.floor(i / COLS) * CELL}px;width:${W}px;height:${H}px`; return m.carrier === "attr" ? `<img l="${N}" style="${pos}" src="${GIF}">` : `<img style="--lqip:${N};${pos}" src="${GIF}">`; }).join("");
		await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${m.css}</style>${html}`);
		shots.push(await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true }));
	}
	await page.close();
	const grab = (N) => {
		const gi = index.get(N);
		const shot = shots[Math.floor(gi / (COLS * 80))];
		const i = gi % (COLS * 80);
		const a = new Float64Array(W * H * 3);
		for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) a[(y * W + x) * 3 + c] = shot.data[((Math.floor(i / COLS) * CELL + y) * shot.info.width + (i % COLS) * CELL + x) * 3 + c];
		return a;
	};
	const model = (N) => Float64Array.from(m.render(Number(N), W, H), (v) => Math.min(255, Math.max(0, v * 255)));
	const cache = new Map();
	const base = (N) => { if (!cache.has(N)) { const B = grab(N); const M0 = model(N); let s = 0; let mx = 0; let at = 0; for (let i = 0; i < B.length; i++) { const d = Math.abs(B[i] - M0[i]); s += d; if (d > mx) { mx = d; at = i; } } cache.set(N, { B, M0, mean: s / B.length, max: mx, at: { x: Math.floor(at / 3) % W, y: Math.floor(at / 3 / W), browser: [B[at - (at % 3)], B[at - (at % 3) + 1], B[at - (at % 3) + 2]], model: [M0[at - (at % 3)], M0[at - (at % 3) + 1], M0[at - (at % 3) + 2]].map((v) => +v.toFixed(1)) } }); } return cache.get(N); };
	let maxAlpha = 0;
	let worst = null;
	let weak = 0;
	let done = 0;
	let pixMeanMax = 0;
	let pixMax = 0;
	let pixMeanSum = 0;
	const perField = m.fields.map((f) => ({ name: f.name, tests: 0, weak: 0, maxAbsAlpha: 0 }));
	for (const t of tests) {
		const { B, M0, mean, max } = base(t.N);
		if (mean > pixMeanMax) pixMeanMax = mean;
		if (max > pixMax) pixMax = max;
		const fld = m.fields[t.f];
		const idx = m.kind === "tclow" && fld.top ? fdiv(t.N, fld.S) : pmod(fdiv(t.N + off, fld.S), BigInt(fld.m));
		for (const delta of [-1n, 1n]) {
			const alt = t.N + (pmod(idx + delta, BigInt(fld.m)) - idx) * fld.S;
			if (alt === t.N) continue;
			const M1 = model(alt);
			let num = 0;
			let den = 0;
			let dm = 0;
			for (let i = 0; i < B.length; i++) { const d = M1[i] - M0[i]; num += (B[i] - M0[i]) * d; den += d * d; dm += Math.abs(d); }
			perField[t.f].tests++;
			done++;
			if (dm / B.length < 0.25) { weak++; perField[t.f].weak++; continue; } // a one-step error would move the picture by less than 0.25/255 on average: not testable
			const alpha = num / den;
			if (Math.abs(alpha) > perField[t.f].maxAbsAlpha) perField[t.f].maxAbsAlpha = Math.abs(alpha);
			if (Math.abs(alpha) > maxAlpha) { maxAlpha = Math.abs(alpha); worst = { payload: String(t.N), field: fld.name, tag: t.tag, delta: Number(delta), alpha, stepMeanAbs: dm / B.length }; }
		}
	}
	let worstMax = null; let worstMean = null;
	for (const [N, c] of cache) { pixMeanSum += c.mean; if (!worstMax || c.max > worstMax.max) worstMax = { payload: String(N), max: c.max, ...c.at }; if (!worstMean || c.mean > worstMean.mean) worstMean = { payload: String(N), mean: c.mean }; }
	const means = [...cache.values()].map((c) => c.mean).sort((a, b) => a - b); const maxes = [...cache.values()].map((c) => c.max).sort((a, b) => a - b);
	const line = { id: m.id, payloads: payloads.length, fieldTests: done, untestableWeak: weak, maxAbsAlpha: maxAlpha, worst, pixelDiffMean: pixMeanSum / cache.size, pixelDiffMeanWorstPayload: pixMeanMax, pixelDiffMax: pixMax, worstMax, worstMean, medianOfPayloadMax: maxes[maxes.length >> 1], p95OfPayloadMax: maxes[Math.floor(maxes.length * 0.95)], payloadsWithMaxOver8: maxes.filter((v) => v > 8).length, perField };
	report.push(line);
	console.log(`${m.id.padEnd(28)} ${payloads.length} edge payloads, ${done} field tests (${weak} too weak to test) | max |alpha| ${maxAlpha.toFixed(3)} at ${worst ? `${worst.payload} field ${worst.field} (${worst.tag})` : "-"} | browser vs model: mean ${line.pixelDiffMean.toFixed(3)}, worst payload mean ${pixMeanMax.toFixed(2)}, max ${pixMax.toFixed(1)}`);
	console.log(`   worst pixel: payload ${worstMax.payload} at (${worstMax.x},${worstMax.y}) browser ${worstMax.browser} model ${worstMax.model}; worst mean: payload ${worstMean.payload} (${worstMean.mean.toFixed(2)}); per-payload max: median ${line.medianOfPayloadMax.toFixed(1)}, p95 ${line.p95OfPayloadMax.toFixed(1)}, ${line.payloadsWithMaxOver8} payloads over 8`);
	console.log(`   per field max|alpha| (untestable/total): ${perField.map((p) => `${p.name} ${p.maxAbsAlpha.toFixed(2)} (${p.weak}/${p.tests})`).join(", ")}`);
}
await browser.close();
writeFileSync(new URL("./out-edgerender.json", import.meta.url), JSON.stringify(report, null, 1));
