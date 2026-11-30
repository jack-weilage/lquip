// End-to-end demo of the new-CSS toolbox: packed 10-bit Oklab cells in bare attributes (a,b,c… read with attr(x type(*))),
// one @function call per cell, optional zero-byte orientation switch from the <img>'s own width/height attributes.
// Renderer: alpha-over 2-stop radial "cone" blobs (R = 1.5 cells) + a base colour layer; colours LS-solved against that model.
import { CPW, BITS, wordNames } from "./gridgen.mjs";
const R = 1.5;

export function decoderCss(W, H, { auto = false } = {}) {
	const n = W * H; // cells; slot n is the base colour
	const f = (s, m) => `mod(round(down,var(--N)/pow(2,mod(var(--I),${CPW})*${BITS}${s ? ` + ${s}` : ""})),${m})`;
	const k = `@function --k(--N,--I){result:oklab(calc(${f(6, 16)}/15) calc(${f(3, 8)}*.08 - .28) calc(${f(0, 8)}*.08 - .28))}`;
	const w = auto ? "var(--W)" : W, h = auto ? "var(--H)" : H;
	const c = `@function --c(--N,--I){result:radial-gradient(calc(${R * 100}%/${w}) calc(${R * 100}%/${h}) at calc((mod(var(--I),${w}) + .5)*100%/${w}) calc((round(down,var(--I)/${w}) + .5)*100%/${h}),--k(var(--N),var(--I)),#0000)}`;
	const word = (i) => `attr(${wordNames[Math.floor(i / CPW)]} type(*))`;
	const dims = auto ? `--W:if(style(attr(width type(<number>)) < attr(height type(<number>))):${H};else:${W});--H:calc(${n}/var(--W));` : "";
	return `${k}${c}[a]{${dims}background:${Array.from({ length: n }, (_, i) => `--c(${word(i)},${i})`).join(",")},image(--k(${word(n)},${n}))}`;
}

// --- colour helpers (sRGB 0..1 <-> Oklab)
const lin = (v) => (v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
const gam = (v) => (v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v);
export function toOklab([r, g, b]) {
	const [lr, lg, lb] = [lin(r), lin(g), lin(b)];
	const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
	const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
	const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
	return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function fromOklab([L, a, b]) {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => gam(Math.min(1, Math.max(0, v))));
}
const quant = ([L, a, b]) => ({ l: Math.round(Math.min(1, Math.max(0, L)) * 15), a: Math.round(Math.min(7, Math.max(0, (a + 0.28) / 0.08))), b: Math.round(Math.min(7, Math.max(0, (b + 0.28) / 0.08))) });
const dequant = ({ l, a, b }) => [l / 15, a * 0.08 - 0.28, b * 0.08 - 0.28];

/** Least-squares cell colours for the alpha-over cone-blob model (compositing is linear in gamma-encoded sRGB). */
function solve(px, pw, ph, W, H) {
	const n = W * H, m = n + 1, np = pw * ph;
	const A = new Float64Array(np * m);
	for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
		let rem = 1; // transmittance left for layers below (first layer is on top)
		for (let i = 0; i < n; i++) {
			const cx = ((i % W) + 0.5) / W, cy = (Math.floor(i / W) + 0.5) / H;
			const d = Math.hypot(((x + 0.5) / pw - cx) / (R / W), ((y + 0.5) / ph - cy) / (R / H));
			const alpha = Math.max(0, 1 - d);
			A[(y * pw + x) * m + i] = rem * alpha;
			rem *= 1 - alpha;
		}
		A[(y * pw + x) * m + n] = rem;
	}
	const out = Array.from({ length: m }, () => [0, 0, 0]);
	const AtA = Array.from({ length: m }, () => new Float64Array(m));
	for (let p = 0; p < np; p++) for (let i = 0; i < m; i++) { const ai = A[p * m + i]; if (ai) for (let j = 0; j < m; j++) AtA[i][j] += ai * A[p * m + j]; }
	for (let i = 0; i < m; i++) AtA[i][i] += 1e-3; // ridge
	for (let ch = 0; ch < 3; ch++) {
		const M = AtA.map((row) => Float64Array.from(row)), rhs = new Float64Array(m);
		for (let p = 0; p < np; p++) for (let i = 0; i < m; i++) rhs[i] += A[p * m + i] * px[p * 3 + ch];
		for (let i = 0; i < m; i++) { // Gaussian elimination (SPD + ridge, no pivoting needed)
			for (let r = i + 1; r < m; r++) { const fct = M[r][i] / M[i][i]; if (fct) { for (let cc = i; cc < m; cc++) M[r][cc] -= fct * M[i][cc]; rhs[r] -= fct * rhs[i]; } }
		}
		for (let i = m - 1; i >= 0; i--) { let s = rhs[i]; for (let cc = i + 1; cc < m; cc++) s -= M[i][cc] * out[cc][ch]; out[i][ch] = Math.min(1, Math.max(0, s / M[i][i])); }
	}
	return out;
}

export function make(W, H, { auto = false } = {}) {
	return {
		css: decoderCss(W, H, { auto }),
		async encode(imagePath, { sharp }) {
			const meta = await sharp(imagePath).metadata();
			const portrait = auto && meta.width < meta.height;
			const [w, h] = portrait ? [H, W] : [W, H];
			const pw = w * 8, ph = h * 8;
			const raw = await sharp(imagePath).removeAlpha().toColourspace("srgb").resize({ width: pw, height: ph, fit: "fill" }).raw().toBuffer();
			const px = Float64Array.from(raw, (v) => v / 255);
			const cols = solve(px, pw, ph, w, h).map((c) => quant(toOklab(c)));
			const words = [];
			cols.forEach((c, i) => { const v = (c.l << 6) | (c.a << 3) | c.b; words[Math.floor(i / CPW)] = (words[Math.floor(i / CPW)] ?? 0) + v * 2 ** ((i % CPW) * BITS); });
			return { attrs: Object.fromEntries(words.map((v, k) => [wordNames[k], String(v)])) };
		},
	};
}
