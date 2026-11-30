// Exact signed cosine (DCT-like) synthesis on a bare <img> with background-blend-mode: difference.
//
//   product basis  cos(pi u x) cos(pi v y) = 1/2 [cos(pi(ux+vy)) + cos(pi(ux-vy))]
//   -> every 2D basis function is the sum of two DIAGONAL RIDGES, and a ridge is a 1D (repeating) gradient.
//   A signed term a*cos(phi) is written as |a| - |a|(1 - sgn(a) cos(phi)); the second part is >= 0 and is
//   SUBTRACTED from the backdrop with `difference` (|B - S| = B - S while B >= S).
//   out = k * ( C - sum_layers S_layer ),  C = alpha*(DC + sum|a|),  k = 1/alpha via a final color-dodge layer.
//
// Layers use an 8-segment piecewise-linear cosine (3 colours p, q and color-mix()es of them).
import { dims, hex, loadPx, num, pct } from "./lib.mjs";

const SEG = 8;
/** piecewise-linear cosine with SEG segments per period */
export function plcos(phase) {
	let t = (phase / (2 * Math.PI)) % 1;
	if (t < 0) t += 1;
	const s = t * SEG, i = Math.floor(s), f = s - i;
	const c0 = Math.cos((i * 2 * Math.PI) / SEG), c1 = Math.cos(((i + 1) * 2 * Math.PI) / SEG);
	return c0 + (c1 - c0) * f;
}
/** list of basis functions for an nx×ny product set. set: "rect" (u<nx, v<ny) or "tri" (u/nx + v/ny < 1) */
export function basisList(nx, ny, set = "rect") {
	const out = [];
	for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) {
		if (!u && !v) continue;
		if (set === "tri" && u / nx + v / ny >= 1) continue;
		out.push({ u, v, ridges: u && v ? [[u, v, 0.5], [u, -v, 0.5]] : [[u, v, 1]] });
	}
	return out;
}
export const ridgeValue = (u, v, x, y) => plcos(Math.PI * (u * x + v * y));
export const basisValue = (b, x, y) => b.ridges.reduce((s, [u, v, w]) => s + w * ridgeValue(u, v, x, y), 0);

/** LS fit of DC + coefficients (per channel, 0..1 units). Returns { dc:[3], a:[[3]...] } */
export function fitDct(px, basis, ridge = 1e-5) {
	const K = basis.length + 1, n = px.w * px.h;
	const A = Array.from({ length: K }, () => new Float64Array(K));
	const B = Array.from({ length: K }, () => new Float64Array(3));
	const w = new Float64Array(K);
	for (let i = 0; i < n; i++) {
		const x = ((i % px.w) + 0.5) / px.w, y = (Math.floor(i / px.w) + 0.5) / px.h;
		w[0] = 1;
		for (let k = 1; k < K; k++) w[k] = basisValue(basis[k - 1], x, y);
		for (let p = 0; p < K; p++) { for (let q = 0; q < K; q++) A[p][q] += w[p] * w[q]; for (let ch = 0; ch < 3; ch++) B[p][ch] += (w[p] * px.data[i * 3 + ch]) / 255; }
	}
	for (let p = 1; p < K; p++) A[p][p] += ridge * n;
	const m = A.map((row, p) => [...row, ...B[p]]);
	for (let col = 0; col < K; col++) {
		let piv = col;
		for (let r = col + 1; r < K; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
		[m[col], m[piv]] = [m[piv], m[col]];
		const d = m[col][col];
		for (let j = col; j < K + 3; j++) m[col][j] /= d;
		for (let r = 0; r < K; r++) if (r !== col) { const f = m[r][col]; if (f) for (let j = col; j < K + 3; j++) m[r][j] -= f * m[col][j]; }
	}
	const sol = m.map((row) => [row[K], row[K + 1], row[K + 2]]);
	return { dc: sol[0], a: sol.slice(1) };
}
/** flat list of ridge layers for a basis: [{u, v (signed), k: basis index, w}] */
export function layerList(basis) {
	const out = [];
	basis.forEach((b, k) => { for (const [u, v, w] of b.ridges) out.push({ u, v, k, w }); });
	return out;
}
const mix = (p, q, wp) => (wp === 1 ? p : wp === 0 ? q : wp === 0.5 ? `color-mix(in srgb,${p},${q})` : `color-mix(in srgb,${p} ${num(wp * 100, 2)}%,${q})`);
/** one ridge layer. p = colour at phase 0, q = colour at phase pi. */
export function ridgeLayerCss(u, v, p, q) {
	const stops = [];
	const period = u && v ? 0.5 : 1; // diagonal tiles hold two periods along the corner-to-corner line
	for (let i = 0; i <= SEG; i++) stops.push(`${mix(p, q, (1 + Math.cos((i * 2 * Math.PI) / SEG)) / 2)} ${pct((i / SEG) * period)}`);
	if (!v) return `linear-gradient(90deg in srgb,${stops.join(",")}) 0 0/${pct(2 / u, 4)} 100%`;
	if (!u) return `linear-gradient(in srgb,${stops.join(",")}) 0 0/100% ${pct(2 / Math.abs(v), 4)}`;
	return `repeating-linear-gradient(to ${v > 0 ? "bottom" : "top"} right in srgb,${stops.join(",")}) 0 0/${pct(2 / u, 4)} ${pct(2 / Math.abs(v), 4)}`;
}
/** phase of layer i: 0 = subtractive (plain difference), 1 = additive (difference between two inversions).
 * Alternating phases cancels the systematic part of Chromium's ordered gradient dither (which otherwise
 * accumulates linearly over the chain) and, for the two ridges of one product term, the DC shift too. */
export const phaseOf = (i, balanced) => (balanced ? i % 2 : 0);
/** decoder for layers given as custom properties --p{i}, --q{i}, base --c, offset --b, gain grey --k. */
export function dctCss(nx, ny, set, sel, balanced = true) {
	const layers = layerList(basisList(nx, ny, set));
	const img = (l, i) => ridgeLayerCss(l.u, l.v, `var(--p${i})`, `var(--q${i})`);
	const sub = [], add = [];
	layers.forEach((l, i) => (phaseOf(i, balanced) ? add : sub).push(img(l, i)));
	// bottom -> top: base colour, S layers, [white, A layers, white], offset, gain
	const stack = [...sub.map((g) => [g, "difference"])];
	if (add.length) stack.push(["linear-gradient(#fff,#fff)", "difference"], ...add.map((g) => [g, "difference"]), ["linear-gradient(#fff,#fff)", "difference"]);
	stack.push(["linear-gradient(var(--b),var(--b))", "difference"], ["linear-gradient(var(--k),var(--k))", "color-dodge"]);
	stack.reverse();
	return `${sel}{background:${stack.map((x) => x[0]).join(",")} var(--c);background-blend-mode:${stack.map((x) => x[1]).join(",")}}`;
}
/** builds the per-image custom properties. Simulates the chain to find the offset beta and range compression alpha. */
export function dctStyle(fit, basis, px, { balanced = true } = {}) {
	const layers = layerList(basis);
	const amp = layers.map((l) => [0, 1, 2].map((ch) => fit.a[l.k][ch] * l.w));
	const Cu = [0, 1, 2].map((ch) => fit.dc[ch] + layers.reduce((s, l, i) => s + (phaseOf(i, balanced) ? -1 : 1) * Math.abs(amp[i][ch]), 0));
	// pointwise: m = C - sum_S S (must be >= 0), f = m + sum_A T (must be <= 1)
	let mMin = 0, top = Math.max(...Cu);
	for (let y = 0; y < px.h; y += 1) for (let x = 0; x < px.w; x += 1) for (let ch = 0; ch < 3; ch++) {
		let m = Cu[ch], f;
		const X = (x + 0.5) / px.w, Y = (y + 0.5) / px.h;
		let t = 0;
		layers.forEach((l, i) => { const c = ridgeValue(l.u, l.v, X, Y); const a = amp[i][ch]; if (phaseOf(i, balanced)) t += Math.abs(a) + a * c; else m -= Math.abs(a) - a * c; });
		f = m + t;
		if (m < mMin) mMin = m;
		if (f > top) top = f;
	}
	const betaU = -mMin * 1.05 + (mMin < 0 ? 0.01 : 0);
	const alpha = Math.min(1, 1 / (top + betaU));
	const beta = Math.ceil(alpha * betaU * 255) / 255;
	const parts = [];
	layers.forEach((l, i) => {
		const sgn = phaseOf(i, balanced) ? -1 : 1; // additive layers use T = |a|(1 + s cos): swap the roles
		parts.push(`--p${i}:${hex(amp[i].map((a) => 510 * alpha * Math.max(0, -sgn * a)))}`, `--q${i}:${hex(amp[i].map((a) => 510 * alpha * Math.max(0, sgn * a)))}`);
	});
	const C = Cu.map((c) => Math.max(0, Math.min(1, alpha * c + beta)));
	parts.push(`--c:color(srgb ${C.map((c) => num(c, 4)).join(" ")})`, `--b:${hex([0, 0, 0].map(() => beta * 255))}`, `--k:color(srgb ${[0, 0, 0].map(() => num(1 - alpha, 4)).join(" ")})`);
	return { style: parts.join(";"), alpha, beta };
}
export function makeDct(nx, ny, set = "rect", o = {}) {
	const sel = `[style*="--p0:"]`;
	const land = dctCss(nx, ny, set, sel, o.balanced ?? true);
	const port = dctCss(ny, nx, set, `${sel}[style*="--o:1"]`, o.balanced ?? true);
	async function encode(imagePath, { sharp }) {
		const px = await loadPx(sharp, imagePath, 48);
		const [cx, cy] = dims(px.portrait, nx, ny);
		const basis = basisList(cx, cy, set);
		const fit = fitDct(px, basis);
		const s = dctStyle(fit, basis, px, o);
		return { style: s.style + (px.portrait ? ";--o:1" : ""), _alpha: s.alpha, _beta: s.beta };
	}
	return { css: land + port, landscapeCss: land, encode, layers: layerList(basisList(nx, ny, set)).length };
}
/** model prediction (ideal float arithmetic) */
export function predictDct(w, h, fit, basis) {
	const out = Buffer.alloc(w * h * 3);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let ch = 0; ch < 3; ch++) {
		let s = fit.dc[ch];
		for (let k = 0; k < basis.length; k++) s += fit.a[k][ch] * basisValue(basis[k], (x + 0.5) / w, (y + 0.5) / h);
		out[(y * w + x) * 3 + ch] = Math.max(0, Math.min(255, Math.round(s * 255)));
	}
	return out;
}
