// Probe 4 (model side, no CSS): how close does a plain quantised luma node grid get to the transform codec?
// Same renderer model (hard cells + blur), same chroma coding (2x2 cosines taken from a tchigh build with a DC-only
// luma pool), same exact-model analysis-by-synthesis objective. Luma coders:
//   pcm:   L = lo + (hi-lo) * idx/(q-1), lo and hi are per-image 6-bit endpoints
//   dpcm:  L = prediction + gain * level[idx]; prediction = left neighbour (top neighbour in the first column),
//          the first node is a 6-bit DC; 8 gains per image
//   dpcm2: prediction = left + top - topleft inside the grid
// usage: bun probes/p04-grid.mjs <pcm|dpcm|dpcm2> nx ny q [gamma]
import { aggregate, fastScore, loadCorpus } from "../../codec/lib.mjs";
import { build } from "../gen.mjs";
import { lsq, meanDist, toRgb8 } from "../lib.mjs";
const [kind, nxS, nyS, qS, gammaS] = process.argv.slice(2);
const nx = +nxS, ny = +nyS, q = +qS, gamma = +(gammaS ?? 1.4);
const n = nx * ny;
const chroma = await build({ nodes: [nx, ny], lumaPool: [1, 1], chromaPool: [2, 2], digits: [7], carrier: "fn", gainLevels: 1, chromaDc: [12, 12] });
const cf = chroma.fields.map((f, i) => ({ ...f, i })).filter((f) => !f.name.startsWith("L"));
const chromaBits = cf.reduce((a, f) => a + Math.log2(f.m), 0);
const rnd = chroma.rnd;
const images = await loadCorpus();
const E = 64; // endpoint / DC levels
const GAINS = [0.02, 0.03, 0.045, 0.065, 0.09, 0.125, 0.17, 0.24];
const shape = Array.from({ length: q }, (_, k) => { const t = q === 1 ? 0 : (k - (q - 1) / 2) / ((q - 1) / 2); return Math.sign(t) * Math.abs(t) ** gamma; });
const bits = chromaBits + (kind === "pcm" ? 2 * Math.log2(E) + n * Math.log2(q) : Math.log2(E) + 3 + (n - 1) * Math.log2(q));
function decodeL(st, L) {
	if (kind === "pcm") { const lo = st.lo / (E - 1), hi = st.hi / (E - 1); for (let k = 0; k < n; k++) L[k] = lo + ((hi - lo) * st.idx[k]) / (q - 1); return; }
	const g = GAINS[st.g];
	for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
		const k = j * nx + i;
		if (k === 0) { L[0] = st.dc / (E - 1); continue; }
		const pred = kind === "dpcm2" && i && j ? L[k - 1] + L[k - nx] - L[k - nx - 1] : i ? L[k - 1] : L[k - nx];
		L[k] = pred + g * shape[st.idx[k]];
	}
}
const rows = [];
const t0 = performance.now();
for (const img of images) {
	const w = img.w32, h = img.h32, P = w * h;
	const target = img.lab32;
	// chroma (and a provisional flat luma) from the transform encoder; ideal node lightness by least squares
	const e0 = chroma.encodeLab(target, w, h);
	const ctl = chroma.controls(e0.idx);
	const lin = rnd.linear(w, h);
	const ideal = lsq(lin, target.subarray(0, P), 1e-6);
	const out = new Float64Array(3 * P), scratch = new Float64Array(3 * P);
	const cost = (st) => { decodeL(st, ctl.L); return meanDist(target, rnd.render(ctl, w, h, out), scratch); };
	const clampI = (v, m) => Math.max(0, Math.min(m - 1, Math.round(v)));
	let best = null;
	const tryStart = (st) => {
		let c = cost(st);
		const fieldsOf = () => [...(kind === "pcm" ? [["lo", E], ["hi", E]] : [["dc", E], ["g", GAINS.length]]), ...Array.from({ length: n }, (_, k) => [k, q])];
		for (let sweep = 0; sweep < 8; sweep++) {
			let changed = false;
			for (const [key, m] of fieldsOf()) {
				if (kind !== "pcm" && key === 0) continue;
				const isIdx = typeof key === "number";
				const cur = isIdx ? st.idx[key] : st[key];
				let keep = cur;
				const lo = m <= 8 ? 0 : Math.max(0, cur - 2), hi = m <= 8 ? m - 1 : Math.min(m - 1, cur + 2);
				for (let v = lo; v <= hi; v++) {
					if (v === cur) continue;
					if (isIdx) st.idx[key] = v; else st[key] = v;
					const e = cost(st);
					if (e < c - 1e-9) { c = e; keep = v; }
				}
				if (isIdx) st.idx[key] = keep; else st[key] = keep;
				if (keep !== cur) changed = true;
			}
			if (!changed) break;
		}
		if (!best || c < best.c) best = { c, st: structuredClone(st) };
	};
	if (kind === "pcm") {
		const mn = Math.min(...ideal), mx = Math.max(...ideal);
		const lo = clampI(mn * (E - 1), E), hi = clampI(mx * (E - 1), E);
		tryStart({ lo, hi, idx: Array.from(ideal, (v) => clampI(((v - lo / (E - 1)) / Math.max(1e-6, (hi - lo) / (E - 1))) * (q - 1), q)) });
	} else {
		for (let g = 0; g < GAINS.length; g++) {
			// sequential greedy with error feedback
			const st = { dc: clampI(ideal[0] * (E - 1), E), g, idx: new Array(n).fill((q - 1) >> 1) };
			const L = new Float64Array(n);
			for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
				const k = j * nx + i;
				if (k === 0) { L[0] = st.dc / (E - 1); continue; }
				const pred = kind === "dpcm2" && i && j ? L[k - 1] + L[k - nx] - L[k - nx - 1] : i ? L[k - 1] : L[k - nx];
				let bi = 0, bd = Infinity;
				for (let v = 0; v < q; v++) { const d = Math.abs(pred + GAINS[g] * shape[v] - ideal[k]); if (d < bd) { bd = d; bi = v; } }
				st.idx[k] = bi;
				L[k] = pred + GAINS[g] * shape[bi];
			}
			st.c0 = cost(st);
			(globalThis.starts ??= []).push(st);
		}
		const starts = globalThis.starts.sort((a, b) => a.c0 - b.c0).slice(0, 2);
		globalThis.starts = [];
		for (const st of starts) tryStart(st);
	}
	decodeL(best.st, ctl.L);
	const r32 = toRgb8(rnd.render(ctl, w, h, new Float64Array(3 * P)));
	const r64 = toRgb8(rnd.render(ctl, img.w64, img.h64, new Float64Array(3 * img.w64 * img.h64)));
	rows.push(fastScore(img, r32, r64));
}
const a = aggregate(rows);
console.log(`${kind} ${nx}x${ny} q=${q} gamma=${gamma}: dE ${a.dE.toFixed(3)} ssim ${a.ssim.toFixed(3)} psnr ${a.psnr.toFixed(2)} | ${bits.toFixed(1)} bits (chroma ${chromaBits.toFixed(1)}) | ${((performance.now() - t0) / images.length).toFixed(0)} ms/img`);
