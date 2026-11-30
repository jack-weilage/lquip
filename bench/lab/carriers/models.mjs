// Linear "fixed alpha layers, free colours" render models used to demo carriers. Every model is linear in its
// colours in gamma-sRGB (CSS composites and, by default, interpolates gradients there), so the encoder can
// solve for the optimal colours exactly with least squares.
import { fitColours, q16, sse } from "./fit.mjs";

const hat = (t, K) => { // t in [0,1] -> K hat weights (evenly spaced stops)
	const s = Math.max(0, Math.min(1, t)) * (K - 1); const i = Math.min(K - 2, Math.floor(s)); const f = s - i;
	const b = new Array(K).fill(0); b[i] = 1 - f; b[i + 1] = f; return b;
};
const linT = (px, deg) => { // CSS linear-gradient parameter for angle deg on a box of aspect px.aspect
	const th = (deg * Math.PI) / 180, W = px.aspect, s = Math.sin(th), c = Math.cos(th), len = Math.abs(W * s) + Math.abs(c);
	return (x, y) => 0.5 + ((((x + 0.5) / px.w - 0.5) * W) * s - ((y + 0.5) / px.h - 0.5) * c) / len;
};
const quant = (cols) => cols.map((c) => q16(c).map((v) => v * 17));

/** cross: linear-gradient(a2, K2 colours @ alpha) over linear-gradient(a1, K1 colours). */
export function fitCross(px, K1, K2, alpha = 8 / 15, step = 15) {
	let best;
	for (let a1 = 0; a1 < 180; a1 += step) for (let a2 = a1 + step; a2 < 180; a2 += step) {
		const t1 = linT(px, a1), t2 = linT(px, a2);
		const basis = (x, y) => [...hat(t1(x, y), K1).map((v) => v * (1 - alpha)), ...hat(t2(x, y), K2).map((v) => v * alpha)];
		const colours = quant(fitColours(px, K1 + K2, basis));
		const err = sse(px, K1 + K2, basis, colours);
		if (!best || err < best.err) best = { err, a1, a2, colours };
	}
	return best;
}
/** polar: radial-gradient(S% S%, centre -> transparent) over conic-gradient(from φ, N colours, first repeated). */
export function fitPolar(px, N, S = 0.7, phis = [0]) {
	let best;
	for (const phi of phis) {
		const basis = (x, y) => {
			const X = ((x + 0.5) / px.w - 0.5) * px.aspect, Y = (y + 0.5) / px.h - 0.5;
			const rho = Math.hypot(X / (S * px.aspect), Y / S);
			const a = Math.max(0, 1 - rho);
			let ang = (Math.atan2(X, -Y) * 180) / Math.PI - phi; ang = ((ang % 360) + 360) % 360;
			const s = (ang / 360) * N, i = Math.floor(s) % N, f = s - Math.floor(s);
			const b = new Array(N + 1).fill(0);
			b[i] += (1 - a) * (1 - f); b[(i + 1) % N] += (1 - a) * f; b[N] = a; return b;
		};
		const colours = quant(fitColours(px, N + 1, basis));
		const err = sse(px, N + 1, basis, colours);
		if (!best || err < best.err) best = { err, phi, colours };
	}
	return best;
}
