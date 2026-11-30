// e03: payload-is-CSS model zoo on a bare <img> (numerical, 32px model): does a per-image colour HINT ("horizon"
// position) or a free middle-stop position beat simply adding another evenly spaced stop, per byte?
//   lin2:        linear-gradient(A,#c1,#c2)            lin2+hint: linear-gradient(A,#c1,H%,#c2)
//   lin3:        linear-gradient(A,#c1,#c2,#c3)        lin3+pos:  linear-gradient(A,#c1,#c2 P%,#c3)
//   lin4:        linear-gradient(A,#c1,#c2,#c3,#c4)    rad2/rad3: radial-gradient(at X% Y%,#c1,#c2[,#c3])
import { deltaE, listCorpus, loadTarget } from "./sandbox.mjs";
function solve(A, b, n) { // normal equations, n small
	const M = A.map((r, i) => [...r, ...b[i]]);
	for (let i = 0; i < n; i++) {
		let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
		[M[i], M[p]] = [M[p], M[i]];
		const d = M[i][i] || 1e-9;
		for (let c = i; c < n + 3; c++) M[i][c] /= d;
		for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i]; for (let c = i; c < n + 3; c++) M[r][c] -= f * M[i][c]; }
	}
	return M.map((r) => r.slice(n));
}
function fit(t, n, weights) { // weights(x,y) -> array of n basis weights. LS colours in sRGB, quantised to #rgb, returns dE
	const A = Array.from({ length: n }, () => new Array(n).fill(0)), b = Array.from({ length: n }, () => [0, 0, 0]);
	const ws = [];
	for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
		const w = weights((x + 0.5) / t.w, (y + 0.5) / t.h); ws.push(w);
		const p = (y * t.w + x) * 3;
		for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += w[i] * w[j]; for (let c = 0; c < 3; c++) b[i][c] += w[i] * t.rgb[p + c]; }
	}
	for (let i = 0; i < n; i++) A[i][i] += 1e-6;
	const cols = solve(A, b, n).map((c) => c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 15) / 15));
	const out = new Float32Array(t.w * t.h * 3);
	ws.forEach((w, p) => { for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[p * 3 + c] += w[i] * cols[i][c]; });
	return deltaE(out, t);
}
const linT = (t, deg) => { const th = (deg * Math.PI) / 180, W = t.renderW, H = t.renderH, len = Math.abs(W * Math.sin(th)) + Math.abs(H * Math.cos(th)); return (x, y) => Math.min(1, Math.max(0, 0.5 + ((x - 0.5) * W * Math.sin(th) - (y - 0.5) * H * Math.cos(th)) / len)); };
const even = (K) => (u) => { const s = u * (K - 1), i = Math.min(K - 2, Math.floor(s)), f = s - i; const w = new Array(K).fill(0); w[i] = 1 - f; w[i + 1] = f; return w; };
const models = {
	lin2: { bytes: 19, run: (t) => { let b = 99; for (let d = 0; d < 360; d += 15) { const u = linT(t, d); b = Math.min(b, fit(t, 2, (x, y) => even(2)(u(x, y)))); } return b; } },
	"lin2+hint": { bytes: 23, run: (t) => { let b = 99; for (let d = 0; d < 360; d += 15) { const u = linT(t, d); for (let h = 0.1; h < 0.95; h += 0.1) { const e = Math.log(0.5) / Math.log(h); b = Math.min(b, fit(t, 2, (x, y) => { const w = u(x, y) ** e; return [1 - w, w]; })); } } return b; } },
	lin3: { bytes: 24, run: (t) => { let b = 99; for (let d = 0; d < 180; d += 15) { const u = linT(t, d); b = Math.min(b, fit(t, 3, (x, y) => even(3)(u(x, y)))); } return b; } },
	"lin3+pos": { bytes: 27, run: (t) => { let b = 99; for (let d = 0; d < 180; d += 15) { const u = linT(t, d); for (let m = 0.1; m < 0.95; m += 0.1) b = Math.min(b, fit(t, 3, (x, y) => { const v = u(x, y); return v < m ? [1 - v / m, v / m, 0] : [0, 1 - (v - m) / (1 - m), (v - m) / (1 - m)]; })); } return b; } },
	lin4: { bytes: 29, run: (t) => { let b = 99; for (let d = 0; d < 180; d += 15) { const u = linT(t, d); b = Math.min(b, fit(t, 4, (x, y) => even(4)(u(x, y)))); } return b; } },
	rad2: { bytes: 26, run: (t) => radial(t, 2) },
	rad3: { bytes: 31, run: (t) => radial(t, 3) },
};
function radial(t, K) { // farthest-corner ellipse at X% Y% (10% steps): "at 30% 60%,#c1,#c2"
	let b = 99;
	for (let cx = 0.1; cx < 0.95; cx += 0.2) for (let cy = 0.1; cy < 0.95; cy += 0.2) {
		const rx = Math.max(cx, 1 - cx) * Math.SQRT2, ry = Math.max(cy, 1 - cy) * Math.SQRT2;
		b = Math.min(b, fit(t, K, (x, y) => even(K)(Math.min(1, Math.hypot((x - cx) / rx, (y - cy) / ry)))));
	}
	return b;
}
const corpus = [];
for (const c of await listCorpus()) corpus.push(await loadTarget(c.path));
for (const [name, m] of Object.entries(models)) {
	let s = 0;
	for (const t of corpus) s += m.run(t);
	console.log(`${name.padEnd(10)} ~${m.bytes} B  model dE ${(s / corpus.length).toFixed(2)}`);
}
