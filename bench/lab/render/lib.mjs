// Render-primitive lab: shared grid sampling, forward models, least squares and decoder builders.
// Every primitive takes a c×r grid of sRGB colours (c×r = W×H for landscape, transposed for portrait)
// passed as raw hex custom properties --c0..--cN (plenty of bits: we isolate RENDERING, not encoding).

// ---------------------------------------------------------------------------------------------
// pixels / grids
export async function loadPx(sharp, path, long = 48) {
	const meta = await sharp(path).metadata();
	const scale = long / Math.max(meta.width, meta.height);
	const w = Math.max(2, Math.round(meta.width * scale));
	const h = Math.max(2, Math.round(meta.height * scale));
	const data = await sharp(path).removeAlpha().toColourspace("srgb").resize({ width: w, height: h, fit: "fill" }).raw().toBuffer();
	return { w, h, data, portrait: meta.height > meta.width };
}
/** Plain area sample of a c×r grid (what the oracle uses before its bicubic upscale). */
export async function sampleGrid(sharp, path, c, r) {
	const data = await sharp(path).removeAlpha().toColourspace("srgb").resize({ width: c, height: r, fit: "fill" }).raw().toBuffer();
	const out = [];
	for (let k = 0; k < c * r; k++) out.push([data[k * 3], data[k * 3 + 1], data[k * 3 + 2]]);
	return out;
}
export const hex = (c) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
export const num = (v, d = 3) => `${+(+v).toFixed(d)}`;
export const pct = (v, d = 3) => `${+(v * 100).toFixed(d)}%`;

// ---------------------------------------------------------------------------------------------
// least squares: out(p) = sum_k w_k(p) c_k (+ optional constant offset per pixel, weight wConst * 255*bg)
/** weights(x,y) -> Float64Array(K) for normalised pixel centre coords. Returns K×3 colours clamped to 0..255. */
export function solve(px, K, weights, { ridge = 1e-4, lo = 0, hi = 255, iters = 60 } = {}) {
	const n = px.w * px.h;
	const A = Array.from({ length: K }, () => new Float64Array(K));
	const b = Array.from({ length: K }, () => new Float64Array(3));
	for (let i = 0; i < n; i++) {
		const w = weights(((i % px.w) + 0.5) / px.w, (Math.floor(i / px.w) + 0.5) / px.h);
		for (let p = 0; p < K; p++) {
			const wp = w[p];
			if (!wp) continue;
			for (let q = 0; q < K; q++) A[p][q] += wp * w[q];
			for (let ch = 0; ch < 3; ch++) b[p][ch] += wp * px.data[i * 3 + ch];
		}
	}
	for (let p = 0; p < K; p++) { A[p][p] += ridge * n; for (let ch = 0; ch < 3; ch++) b[p][ch] += ridge * n * 128; }
	// unconstrained solve (Gauss-Jordan), then clamped Gauss-Seidel sweeps (projected coordinate descent)
	const m = A.map((row, p) => [...row, ...b[p]]);
	for (let col = 0; col < K; col++) {
		let piv = col;
		for (let r = col + 1; r < K; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
		[m[col], m[piv]] = [m[piv], m[col]];
		const d = m[col][col];
		for (let j = col; j < K + 3; j++) m[col][j] /= d;
		for (let r = 0; r < K; r++) if (r !== col) { const f = m[r][col]; if (f) for (let j = col; j < K + 3; j++) m[r][j] -= f * m[col][j]; }
	}
	const c = m.map((row) => [row[K], row[K + 1], row[K + 2]]);
	let clipped = false;
	for (const v of c) for (let ch = 0; ch < 3; ch++) if (v[ch] < lo || v[ch] > hi) { clipped = true; v[ch] = Math.max(lo, Math.min(hi, v[ch])); }
	if (clipped) for (let it = 0; it < iters; it++) for (let p = 0; p < K; p++) for (let ch = 0; ch < 3; ch++) {
		let s = b[p][ch];
		for (let q = 0; q < K; q++) if (q !== p) s -= A[p][q] * c[q][ch];
		c[p][ch] = Math.max(lo, Math.min(hi, s / A[p][p]));
	}
	return c;
}
/** Model prediction as raw RGB buffer at w×h. */
export function predict(w, h, K, weights, colours) {
	const out = Buffer.alloc(w * h * 3);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const wt = weights((x + 0.5) / w, (y + 0.5) / h);
		for (let ch = 0; ch < 3; ch++) { let v = 0; for (let k = 0; k < K; k++) v += wt[k] * colours[k][ch]; out[(y * w + x) * 3 + ch] = Math.max(0, Math.min(255, Math.round(v))); }
	}
	return out;
}

// ---------------------------------------------------------------------------------------------
// 1D kernels
const erf = (x) => { const s = Math.sign(x); const a = Math.abs(x); const t = 1 / (1 + 0.3275911 * a); return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); };
const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
/** box cells blurred by a Gaussian (sigma in units of the cell), renormalised at the edges */
export const boxGauss1D = (n, sigma, edge = "renorm") => (x) => {
	const o = new Float64Array(n);
	const s = sigma / n;
	let sum = 0;
	for (let i = 0; i < n; i++) {
		let v = Phi(((i + 1) / n - x) / s) - Phi((i / n - x) / s);
		if (edge === "mirror") v += Phi((-(i) / n - x) / s) - Phi((-(i + 1) / n - x) / s) + Phi(((2 - i / n) - x) / s) - Phi(((2 - (i + 1) / n) - x) / s);
		if (edge === "clamp") { if (i === 0) v += Phi((0 - x) / s); if (i === n - 1) v += 1 - Phi((1 - x) / s); }
		o[i] = v; sum += v;
	}
	for (let i = 0; i < n; i++) o[i] /= sum;
	return o;
};
/** linear hats at cell centres, clamped at the ends; optional plateau fraction and smoothstep */
export const hat1D = (n, { plateau = 0, smooth = false, ease = 0 } = {}) => (x) => {
	const o = new Float64Array(n);
	const t = x * n - 0.5;
	if (t <= 0) { o[0] = 1; return o; }
	if (t >= n - 1) { o[n - 1] = 1; return o; }
	const i = Math.floor(t);
	let f = t - i;
	if (plateau) f = Math.max(0, Math.min(1, (f - plateau) / (1 - 2 * plateau)));
	if (smooth) f = f * f * (3 - 2 * f);
	if (ease) f = f < 0.5 ? 0.5 * (2 * f) ** ease : 1 - 0.5 * (2 - 2 * f) ** ease;
	o[i] = 1 - f; o[i + 1] = f;
	return o;
};
export const separable = (c, r, kx, ky) => (x, y) => {
	const a = kx(x), b = ky(y);
	const o = new Float64Array(c * r);
	for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) o[j * c + i] = a[i] * b[j];
	return o;
};
/** alpha-over stack of radial kernels: cell k listed first = painted on top. profile(rho)->alpha. Slot K = backdrop. */
export const blobOver = (c, r, R, profile, order) => {
	const cells = [];
	for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) cells.push([(i + 0.5) / c, (j + 0.5) / r]);
	const ord = order ?? cells.map((_, k) => k);
	return (x, y) => {
		const o = new Float64Array(c * r + 1);
		let rest = 1;
		for (const k of ord) {
			const a = profile(Math.hypot((x - cells[k][0]) / (R / c), (y - cells[k][1]) / (R / r)));
			o[k] = rest * a; rest *= 1 - a;
		}
		o[c * r] = rest;
		return o;
	};
};
export const piecewise = (stops) => (rho) => {
	if (rho >= stops[stops.length - 1][0]) return stops[stops.length - 1][1];
	for (let i = 1; i < stops.length; i++) if (rho <= stops[i][0]) { const [p0, a0] = stops[i - 1], [p1, a1] = stops[i]; return a0 + ((a1 - a0) * (rho - p0)) / (p1 - p0); }
	return 0;
};

// ---------------------------------------------------------------------------------------------
// decoder fragments. v(k) = css colour expression for cell k
export const v = (k) => `var(--c${k})`;
/** r disjoint row tiles of hard cells (H layers, W colours each) */
export function hardCellsCss(c, r, col = v) {
	const layers = [];
	for (let j = 0; j < r; j++) {
		const stops = [];
		for (let i = 0; i < c; i++) stops.push(`${col(j * c + i)} ${i ? "0 " : ""}${i < c - 1 ? pct((i + 1) / c) : ""}`.trim());
		layers.push(`linear-gradient(90deg,${stops.join(",")}) 0 ${r > 1 ? pct(j / (r - 1)) : "0"}/100% ${pct(1 / r, 4)} no-repeat`);
	}
	return layers.join(",");
}
/** The alpha-keyed blur filter for a bare <img>. sx, sy: sigma as a fraction of the box width / height.
 * The placeholder background must be painted with alpha a (< 1); slope/intercept map a -> 0 and 1 -> 1.
 *   1. blur everything, force alpha to 1 (unpremultiplying renormalises the blur at the box edges)
 *   2. clip that to where the element painted anything (keeps border-radius / transparent regions);
 *      slope 1.6/a so that anti-aliased seams between background tiles (alpha >= .64a) still count as painted
 *   3. composite the source's fully opaque pixels (the loaded image) on top, untouched */
export function keyFilterUrl(sx, sy, { slope = 5, intercept = -4 } = {}) {
	const a = -intercept / slope; // placeholder alpha
	const svg = `<svg xmlns="http://www.w3.org/2000/svg"><filter id="f" color-interpolation-filters="sRGB" primitiveUnits="objectBoundingBox" x="0" y="0" width="1" height="1"><feGaussianBlur stdDeviation="${num(sx, 4)} ${num(sy, 4)}"/><feComponentTransfer result="b"><feFuncA type="linear" slope="999"/></feComponentTransfer><feComponentTransfer in="SourceAlpha" result="m"><feFuncA type="linear" slope="${num(1.6 / a, 3)}"/></feComponentTransfer><feComposite in="b" in2="m" operator="in" result="p"/><feComponentTransfer in="SourceGraphic"><feFuncA type="linear" slope="${slope}" intercept="${intercept}"/></feComponentTransfer><feComposite in2="p"/></filter></svg>`;
	return `url('data:image/svg+xml,${svg.replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/"/g, "%22")}#f')`;
}
export function dims(portrait, W, H) { return portrait ? [H, W] : [W, H]; }
/** Emits both orientations: landscape rule on SEL, portrait rule on SEL[style*="--p:1"]. build(c,r) -> declarations. */
export function bothOrientations(W, H, build, sel = `[style*="--c0:"]`) {
	const land = build(W, H, sel);
	const port = build(H, W, `${sel}[style*="--p:1"]`);
	return { css: land + port, landscapeCss: land };
}
export function styleFor(colours, portrait, suffix = "") {
	return colours.map((c, k) => `--c${k}:${hex(c)}${suffix}`).join(";") + (portrait ? ";--p:1" : "");
}
