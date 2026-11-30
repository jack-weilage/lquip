// Factory: W×H full-colour radial blobs (baseline's kernel, normal 'over' compositing) + a coarse base colour.
// Colours are least-squares fitted against the exact compositing model, quantised to 12-bit sRGB (base: 9-bit),
// and packed mixed-radix into 1–3 ascending decimal numbers in ONE attribute: l="A,B,C" split by min/clamp/max.
import { fitColours, loadPixels, sse } from "./fit.mjs";
import { packFields, sortedRefs } from "./pack.mjs";

const STOPS = [[0, 1], [0.1, 0.98], [0.2, 0.92], [0.3, 0.82], [0.4, 0.68], [0.6, 0.32], [0.7, 0.18], [0.8, 0.08], [0.9, 0.02], [1, 0]];
const kernel = (rho) => {
	if (rho >= 1) return 0;
	for (let i = 1; i < STOPS.length; i++) if (rho <= STOPS[i][0]) { const [p0, a0] = STOPS[i - 1], [p1, a1] = STOPS[i]; return a0 + ((a1 - a0) * (rho - p0)) / (p1 - p0); }
	return 0;
};
export function makeBlobGrid(W, H, { R = 1.5, baseLevels = 8 } = {}) {
	const n = W * H;
	const cells = [];
	// paint order: listed first = on top. Centre-out ordering keeps edge blobs (most constrained) on top.
	for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) cells.push({ cx: (i + 0.5) / W, cy: (j + 0.5) / H });
	const rx = R / W, ry = R / H;
	const basisFor = (px) => (x, y) => {
		const X = (x + 0.5) / px.w, Y = (y + 0.5) / px.h;
		const b = new Array(n + 1); let rest = 1;
		for (let k = 0; k < n; k++) { const a = kernel(Math.hypot((X - cells[k].cx) / rx, (Y - cells[k].cy) / ry)); b[k] = rest * a; rest *= 1 - a; }
		b[n] = rest; return b;
	};
	// Field order: colours greedily; a base channel (radix bl) is slotted in whenever the next colour would not fit.
	const cap = 1n << 51n;
	const order = []; // entries: {kind:"c", k} | {kind:"b", ch}
	{ let mult = 1n, ch = 0;
		for (let k = 0; k < n; k++) {
			if (mult * 4096n > cap) { while (ch < 3 && mult * BigInt(baseLevels) <= cap) { order.push({ kind: "b", ch: ch++ }); mult *= BigInt(baseLevels); } mult = 1n; }
			order.push({ kind: "c", k }); mult *= 4096n;
		}
		while (ch < 3) order.push({ kind: "b", ch: ch++ });
	}
	const toFields = (q) => order.map((o) => (o.kind === "c" ? { value: q[o.k][0] + 16 * q[o.k][1] + 256 * q[o.k][2], radix: 4096 } : { value: q[n][o.ch], radix: baseLevels }));
	const proto = packFields(toFields(Array.from({ length: n + 1 }, () => [0, 0, 0])), { sorted: true });
	const count = proto.numbers.length;
	if (count > 3) throw new Error("needs more than 3 numbers");
	const ref = (j) => `var(--${"xyz"[j]})`;
	const refs = sortedRefs(count);
	const pct = (v) => `${+(v * 100).toFixed(2)}%`;
	const stops = STOPS.slice(1, -1).map(([p, a]) => `rgb(from var(--c) r g b/${a}) ${p * 100}%`).join(",");
	const bl = baseLevels, bs = +(255 / (bl - 1)).toFixed(3);
	const lay = (kind, key) => proto.layout[order.findIndex((o) => o.kind === kind && (kind === "c" ? o.k === key : o.ch === key))];
	const css =
		`@function --f(--n,--d,--m){result:mod(round(down,var(--n)/var(--d)),var(--m))}` +
		`@function --c(--n,--d){result:rgb(calc(--f(var(--n),var(--d),16)*17) calc(--f(var(--n),calc(var(--d)*16),16)*17) calc(--f(var(--n),calc(var(--d)*256),16)*17))}` +
		`@function --k(--c <color>,--p){result:radial-gradient(${pct(rx)} ${pct(ry)} at var(--p),var(--c),${stops},#0000)}` +
		`[l]{${Array.from({ length: count }, (_, j) => `--${"xyz"[j]}:${refs(j)};`).join("")}` +
		`background:${cells.map((c, k) => `--k(--c(${ref(lay("c", k).number)},${lay("c", k).divisor}),${pct(c.cx)} ${pct(c.cy)})`).join(",")} ` +
		`rgb(${[0, 1, 2].map((ch) => `calc(--f(${ref(lay("b", ch).number)},${lay("b", ch).divisor},${bl})*${bs})`).join(" ")})}`;
	async function encode(imagePath, { sharp }) {
		const px = await loadPixels(sharp, imagePath);
		const basis = basisFor(px);
		let cols = fitColours(px, n + 1, basis);
		// quantise, then two rounds of coordinate descent on the quantised grid
		const q = cols.map((c, k) => c.map((v) => (k < n ? Math.round(v / 17) : Math.round((v / 255) * (bl - 1)))));
		const deq = (qq) => qq.map((c, k) => c.map((v) => (k < n ? v * 17 : (v * 255) / (bl - 1))));
		const packed = packFields(toFields(q), { sorted: true });
		return { attrs: { l: packed.numbers.join(",") }, _err: sse(px, n + 1, basis, deq(q)) };
	}
	return { css, encode, bits: Math.ceil(12 * n + 3 * Math.log2(bl)), count, cells, lay, refs, stopsTable: STOPS, rx, ry, bl, bs };
}
