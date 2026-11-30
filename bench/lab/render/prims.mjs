// Render primitives as harness methods. make(prim, W, H, opts) -> { css, landscapeCss, element, encode, model }.
// All take raw hex colours per cell (--c0..), so only the RENDERING differs between them.
import { blobOver, bothOrientations, boxGauss1D, dims, hardCellsCss, hat1D, keyFilterUrl, loadPx, num, pct, piecewise, sampleGrid, separable, solve, styleFor, v } from "./lib.mjs";

const GAUSS_STOPS = (() => { const s = []; for (let i = 0; i <= 8; i++) { const p = i / 8; s.push([p, (Math.exp(-4.5 * p * p) - Math.exp(-4.5)) / (1 - Math.exp(-4.5))]); } return s; })();
const SHIPPED_STOPS = [[0, 1], [0.1, 0.98], [0.2, 0.92], [0.3, 0.82], [0.4, 0.68], [0.6, 0.32], [0.7, 0.18], [0.8, 0.08], [0.9, 0.02], [1, 0]];
const PROFILES = { cone: [[0, 1], [1, 0]], gauss: GAUSS_STOPS, shipped: SHIPPED_STOPS };

export function make(prim, W, H, o = {}) {
	const def = DEFS[prim](W, H, o);
	const { css, landscapeCss } = bothOrientations(W, H, def.build);
	const extra = def.extra ?? 0; // extra colours (e.g. a base colour)
	async function encode(imagePath, { sharp }) {
		const px = await loadPx(sharp, imagePath, 48);
		const [c, r] = dims(px.portrait, W, H);
		let colours;
		if (o.solve) colours = solve(px, c * r + extra, def.model(c, r, px));
		else {
			colours = await sampleGrid(sharp, imagePath, c, r);
			if (extra) { const m = [0, 1, 2].map((ch) => colours.reduce((s, q) => s + q[ch], 0) / colours.length); colours.push(m); }
		}
		const out = { style: styleFor(colours, px.portrait, def.suffix ?? "") };
		if (def.inner) out.inner = def.inner;
		return out;
	}
	return { css, landscapeCss, element: def.element ?? "img", encode, model: def.model, extra };
}

// placeholder alpha (hex) -> alpha transfer that maps it to 0 and 1 to 1
const KEY = { 80: { slope: 3, intercept: -2 }, cc: { slope: 5, intercept: -4 }, f0: { slope: 17, intercept: -16 }, fe: { slope: 255, intercept: -254 } };
const DEFS = {
	// --- hard cells, nothing else (nearest neighbour reference) ---------------------------------
	cells: () => ({
		build: (c, r, sel) => `${sel}{background:${hardCellsCss(c, r)}}`,
		model: (c, r) => separable(c, r, boxGauss1D(c, 0.001), boxGauss1D(r, 0.001)),
	}),
	// --- bare <img>: half-transparent hard cells + alpha-keyed SVG blur (constant data: URL) -----
	svgkey: (W, H, { sigma = 0.5, alpha = "cc" }) => ({
		suffix: alpha,
		build: (c, r, sel) => `${sel}{background:${hardCellsCss(c, r)};filter:${keyFilterUrl(sigma / c, sigma / r, KEY[alpha])}}`,
		model: (c, r) => separable(c, r, boxGauss1D(c, sigma), boxGauss1D(r, sigma)),
	}),
	// --- bare <img>: half-transparent row gradients (linear in x) + alpha-keyed SVG blur ---------
	svgkeylin: (W, H, { sigma = 0.4, sigmaX = 0.15 }) => ({
		suffix: "cc",
		build: (c, r, sel) => {
			const layers = [];
			for (let j = 0; j < r; j++) layers.push(`linear-gradient(90deg,${Array.from({ length: c }, (_, i) => `${v(j * c + i)} ${pct((i + 0.5) / c)}`).join(",")}) 0 ${pct(j / (r - 1))}/100% ${pct(1 / r, 4)} no-repeat`);
			return `${sel}{background:${layers.join(",")};filter:${keyFilterUrl(sigmaX / c, sigma / r, { slope: 5, intercept: -4 })}}`;
		},
		model: (c, r) => separable(c, r, hat1D(c), boxGauss1D(r, sigma)),
	}),
	// --- wrapper div + child with backdrop-filter: blur() --------------------------------------
	backdrop: (W, H, { sigma = 0.5, edge = "mirror" }) => ({
		element: "div",
		inner: "<i></i>",
		build: (c, r, sel) => `${sel}{background:${hardCellsCss(c, r)};container-type:size}${sel}>i{display:block;height:100%;backdrop-filter:blur(${num((sigma * 100) / c)}cqw)}`,
		model: (c, r, px) => separable(c, r, boxGauss1D(c, sigma, edge), boxGauss1D(r, (sigma * px.w * r) / (px.h * c), edge)),
	}),
	// --- div + ::before: EXACT bilinear. odd rows = opaque bands on the element, even rows = bands on
	//     ::before masked by a vertical tent. plateau p flattens the cell centres (cheap ease). ------
	bilin: (W, H, { plateau = 0, space = "", ease = 0 }) => ({
		element: "div",
		build: (c, r, sel) => {
			const sp = space ? ` in ${space}` : ease ? " in srgb" : "";
			// ease p: each segment is split at its middle (a 50% color-mix stop) and both halves get a colour hint,
			// giving t^p / 1-(1-t)^p halves: an S-curve with zero slope at the cell centres (no creases).
			const h = ease ? 0.5 ** (1 / ease) : 0;
			const seg = (n, i, col, mid) => {
				const a = (i + 0.5) / n, b = (i + 1.5) / n, m = (a + b) / 2;
				if (plateau) return [`${col(i)} ${pct((i + 0.5 - plateau) / n)} ${pct((i + 0.5 + plateau) / n)}`];
				if (!ease || i === n - 1) return [`${col(i)} ${pct(a)}`];
				return [`${col(i)} ${pct(a)}`, pct(a + (m - a) * h), `${mid(i)} ${pct(m)}`, pct(m + (b - m) * (1 - h))];
			};
			const row = (j) => `linear-gradient(90deg${sp},${Array.from({ length: c }, (_, i) => seg(c, i, (q) => v(j * c + q), (q) => `color-mix(in srgb,${v(j * c + q)},${v(j * c + q + 1)})`)).flat().join(",")})`;
			const band = (j) => `${row(j)} 0 ${r === 2 ? "0" : pct((j - 0.5) / r / (1 - 2 / r))}/100% ${pct(2 / r)} no-repeat`;
			const odd = [], even = [];
			for (let j = 0; j < r; j++) (j % 2 ? odd : even).push(band(j));
			const mask = `linear-gradient(${Array.from({ length: r }, (_, j) => seg(r, j, (q) => (q % 2 ? "#0000" : "#000"), () => "#0008")).flat().join(",")})`;
			return `${sel}{background:${odd.join(",")}}${sel}::before{content:"";position:absolute;inset:0;background:${even.join(",")};mask:${mask}}`;
		},
		model: (c, r) => separable(c, r, hat1D(c, { plateau, ease }), hat1D(r, { plateau, ease })),
	}),
	// --- bare <img>: alpha-over radial blobs (profile: cone = 2 stops, gauss = 9 stops, shipped) ---
	blob: (W, H, { R = 1.7, profile = "cone" }) => ({
		extra: 1,
		build: (c, r, sel) => {
			const st = PROFILES[profile];
			const layers = [];
			for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) {
				const k = j * c + i;
				const stops = profile === "cone" ? `${v(k)},#0000` : st.map(([p, a]) => (a === 1 ? v(k) : a === 0 ? "#0000" : `rgb(from ${v(k)} r g b/${num(a)}) ${pct(p)}`)).join(",");
				layers.push(`radial-gradient(${pct(R / c)} ${pct(R / r)} at ${pct((i + 0.5) / c)} ${pct((j + 0.5) / r)},${stops})`);
			}
			return `${sel}{background:${layers.join(",")} ${v(c * r)}}`;
		},
		model: (c, r) => blobOver(c, r, R, piecewise(PROFILES[profile])),
	}),
	// --- bare <img>: exact-at-band-centres bilinear from K sub-bands per row (color-mix'ed stops) --
	strips: (W, H, { K = 4 }) => ({
		build: (c, r, sel) => {
			const S = r * K;
			const layers = [];
			for (let s = 0; s < S; s++) {
				const t = Math.max(0, Math.min(r - 1, ((s + 0.5) / S) * r - 0.5));
				const j = Math.min(r - 2, Math.floor(t)), f = t - j;
				const stops = Array.from({ length: c }, (_, i) => `${f < 1e-6 ? v(j * c + i) : f > 1 - 1e-6 ? v((j + 1) * c + i) : `color-mix(in srgb,${v((j + 1) * c + i)} ${pct(f, 2)},${v(j * c + i)})`} ${pct((i + 0.5) / c)}`);
				// decreasing coverage so there are no seams: band s covers the top (s+1)/S
				layers.push(`linear-gradient(90deg,${stops.join(",")}) 0 0/100% ${pct((s + 1) / S, 4)} no-repeat`);
			}
			return `${sel}{background:${layers.join(",")}}`;
		},
		model: (c, r) => {
			const kx = hat1D(c), ky = hat1D(r), S = r * K;
			return (x, y) => { const a = kx(x), b = ky((Math.min(S - 1, Math.floor(y * S)) + 0.5) / S); const o = new Float64Array(c * r); for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) o[j * c + i] = a[i] * b[j]; return o; };
		},
	}),
	// --- bare <img>, NO filter: exact ADDITIVE gaussian splats. Each cell is an opaque radial gradient
	//     colour -> black blended with `difference` over white (inverted accumulator: 1 - sum), one white
	//     difference layer inverts back, two color-dodge layers divide by the 1D edge falloff. ------------
	addgauss: (W, H, { sigma = 0.55, R = 1.5, seg = 8 }) => {
		const g = (rho) => { const t = Math.exp(-((R * rho) ** 2) / (2 * sigma * sigma)), e = Math.exp(-(R * R) / (2 * sigma * sigma)); return rho >= 1 ? 0 : (t - e) / (1 - e); };
		const prof = piecewise(Array.from({ length: seg + 1 }, (_, i) => [i / seg, g(i / seg)]));
		// 1D lattice sum of the radial profile along an axis through cell centres; s normalises the interior 2D sum to 1
		const geo = (c, r) => {
			const A = (x, y) => { let a = 0; for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) a += prof(Math.hypot((x - (i + 0.5) / c) * c / R, (y - (j + 0.5) / r) * r / R)); return a; };
			// interior value from an infinite lattice
			let inf = 0, cnt = 0;
			for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { let t = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) t += prof(Math.hypot((a / 4 - i) / R, (b / 4 - j) / R)); inf += t; cnt++; }
			const s = cnt / inf;
			const edge = (n, along) => { // D = 1 - E at 4 samples per cell, E = 1D falloff of the lattice sum
				const pts = [];
				for (let k = 0; k <= 4 * n; k++) { const t = k / (4 * n); const e = Math.min(1, (along === "x" ? A(t, 0.5) : A(0.5, t)) / (along === "x" ? A(0.5, 0.5) : A(0.5, 0.5))); pts.push([t, +(1 - e).toFixed(4)]); }
				return pts;
			};
			return { s, dx: edge(c, "x"), dy: edge(r, "y") };
		};
		return {
			build: (c, r, sel) => {
				const { s, dx, dy } = geo(c, r);
				const layers = [];
				for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) {
					const k = j * c + i;
					const stops = Array.from({ length: seg + 1 }, (_, q) => (q === seg ? "#000" : `color-mix(in srgb,${v(k)} ${num(s * prof(q / seg) * 100, 2)}%,#000)`));
					layers.push(`radial-gradient(${pct(R / c)} ${pct(R / r)} at ${pct((i + 0.5) / c)} ${pct((j + 0.5) / r)} in srgb,${stops.join(",")})`);
				}
				const dodge = (pts, dir) => { const keep = pts.filter(([, d], q) => d > 0 || (pts[q - 1]?.[1] > 0) || (pts[q + 1]?.[1] > 0)); return `linear-gradient(${dir} in srgb,${keep.map(([t, d]) => `color(srgb ${d} ${d} ${d}) ${pct(t)}`).join(",")})`; };
				const stack = [dodge(dy, "180deg"), dodge(dx, "90deg"), "linear-gradient(#fff,#fff)", ...layers];
				return `${sel}{background:${stack.join(",")} #fff;background-blend-mode:color-dodge,color-dodge,${Array.from({ length: layers.length + 1 }, () => "difference").join(",")}}`;
			},
			model: (c, r) => {
				const { s, dx, dy } = geo(c, r);
				const px_ = piecewise(dx), py_ = piecewise(dy);
				return (x, y) => {
					const o = new Float64Array(c * r);
					const div = (1 - px_(x)) * (1 - py_(y));
					for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) o[j * c + i] = (s * prof(Math.hypot((x - (i + 0.5) / c) * c / R, (y - (j + 0.5) / r) * r / R))) / div;
					return o;
				};
			},
		};
	},
};
