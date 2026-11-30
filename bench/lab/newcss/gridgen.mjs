// Generic packed W×H colour-grid decoders, two flavours that must render identically:
//   unrolled(W,H): what a generator emits for "old" CSS — every cell's bit maths and gradient written out;
//   compact(W,H):  @function + if() word-select + row macros (loops by repetition).
// Payload: words --a,--b,... (or attrs a,b,...), each packing 5 cells × 10 bits (4 L, 3 a, 3 b), cell i in word floor(i/5).
export const CPW = 5, BITS = 10;
export const wordNames = "abcdefghijklmnopqrstuvwxyz".split("");
export const nWords = (W, H) => Math.ceil((W * H) / CPW);
const R = 1.5; // blob radius in cells
const STOPS = [[.98, 10], [.92, 20], [.82, 30], [.68, 40], [.32, 60], [.18, 70], [.08, 80], [.02, 90]];

export function compact(W, H, { carrier = "var", profile = "shipped", hoist = false } = {}) {
	const n = nWords(W, H);
	const word = (k) => (carrier === "var" ? `var(--${wordNames[k]})` : `attr(${wordNames[k]} type(*))`);
	const sel = carrier === "var" ? `[style*="--a:"]` : `[a]`;
	// NOTE: @function has DYNAMIC scope — a parameter named --a would shadow the payload word --a inside callees, so params are upper-case.
	// --w(k): k-th payload word. --x(i,s,m): bit-field of cell i at shift s, modulus m.
	const w = `@function --w(--K <number>){result:if(${Array.from({ length: n }, (_, k) => (k < n - 1 ? `style(--K:${k}):${word(k)}` : `else:${word(k)}`)).join(";")})}`;
	const x = `@function --x(--S,--M:8){result:mod(round(down,--w(round(down,var(--I)/${CPW}))/pow(2,mod(var(--I),${CPW})*${BITS} + var(--S))),var(--M))}`;
	// --k(a): colour of cell --i (read from the caller's scope) at alpha a.
	const k = `@function --k(--A:1){result:oklab(calc(--x(6,16)/15) calc(--x(3)*.08 - .28) calc(--x(0)*.08 - .28)/var(--A))}`;
	const pos = `calc((mod(var(--I),${W}) + .5)*100%/${W}) calc((round(down,var(--I)/${W}) + .5)*100%/${H})`;
	const size = `${(R * 100) / W}% ${(R * 100) / H}%`;
	let c;
	if (hoist) {
		// Typed parameters are computed ONCE at the call boundary; untyped ones are token macros re-evaluated at every use.
		// So the cell colour is evaluated in --c and handed to --g as a <color>; alpha variants derive from it with relative colour.
		const st = profile === "shipped" ? `var(--C),${STOPS.map(([a, p]) => `--o(${String(a).slice(1)})${p}%`).join(",")},#0000` : `var(--C),--o(0)`;
		c = `@function --o(--A){result:oklab(from var(--C) l a b/var(--A))}` +
			`@function --g(--C <color>,--P){result:radial-gradient(${size} at var(--P),${st})}` +
			`@function --c(--I){result:--g(--k(),${pos})}`;
	} else {
		const stops = profile === "shipped" ? `--k(),${STOPS.map(([a, p]) => `--k(${String(a).slice(1)})${p}%`).join(",")},#0000` : `--k(),--k(0)`;
		c = `@function --c(--I){result:radial-gradient(${size} at ${pos},${stops})}`;
	}
	// --r(i): one row of W cells starting at index i; the rule lists H rows.
	const r = `@function --r(--J){result:${Array.from({ length: W }, (_, j) => (j ? `--c(calc(var(--J) + ${j}))` : `--c(var(--J))`)).join(",")}}`;
	const rule = `${sel}{background:${Array.from({ length: H }, (_, y) => `--r(${y * W})`).join(",")}}`;
	return w + x + k + c + r + rule;
}

export function unrolled(W, H, { carrier = "var", profile = "shipped" } = {}) {
	const word = (k) => (carrier === "var" ? `var(--${wordNames[k]})` : `attr(${wordNames[k]} type(*))`);
	const sel = carrier === "var" ? `[style*="--a:"]` : `[a]`;
	const layers = [];
	for (let i = 0; i < W * H; i++) {
		const f = (s, m) => `mod(round(down,${word(Math.floor(i / CPW))}/${2 ** ((i % CPW) * BITS + s)}),${m})`;
		const col = (a) => `oklab(calc(${f(6, 16)}/15) calc(${f(3, 8)}*.08 - .28) calc(${f(0, 8)}*.08 - .28)${a === undefined ? "" : `/${a}`})`;
		const stops = profile === "shipped" ? `${col()},${STOPS.map(([a, p]) => `${col(String(a).slice(1))} ${p}%`).join(",")},#0000` : `${col()},${col(0)}`;
		layers.push(`radial-gradient(${(R * 100) / W}% ${(R * 100) / H}% at calc(${(i % W) + .5}*100%/${W}) calc(${Math.floor(i / W) + .5}*100%/${H}),${stops})`);
	}
	return `${sel}{background:${layers.join(",")}}`;
}

/** Packs W*H cells ({l:0..15,a:0..7,b:0..7}) into words. */
export function pack(cells) {
	const words = [];
	for (let i = 0; i < cells.length; i++) {
		const v = (cells[i].l << 6) | (cells[i].a << 3) | cells[i].b;
		words[Math.floor(i / CPW)] = (words[Math.floor(i / CPW)] ?? 0) + v * 2 ** ((i % CPW) * BITS);
	}
	return words;
}

/**
 * fast(W,H): the middle road — ONE @function call per cell (two for the 10-stop profile), bit maths inlined in its body,
 * cells listed explicitly in the rule as --c(<word>,<i>). ~8 µs per @function call in Chromium 158 makes call count the
 * thing to minimise; text repeated in the rule compresses away under brotli.
 */
export function fast(W, H, { carrier = "var", profile = "shipped" } = {}) {
	const word = (k) => (carrier === "var" ? `var(--${wordNames[k]})` : `attr(${wordNames[k]} type(*))`);
	const sel = carrier === "var" ? `[style*="--a:"]` : `[a]`;
	const f = (s, m) => `mod(round(down,var(--N)/pow(2,mod(var(--I),${CPW})*${BITS}${s ? ` + ${s}` : ""})),${m})`;
	const col = `oklab(calc(${f(6, 16)}/15) calc(${f(3, 8)}*.08 - .28) calc(${f(0, 8)}*.08 - .28))`;
	const pos = `calc((mod(var(--I),${W}) + .5)*100%/${W}) calc((round(down,var(--I)/${W}) + .5)*100%/${H})`;
	const size = `${(R * 100) / W}% ${(R * 100) / H}%`;
	const fn = profile === "shipped"
		? `@function --g(--C <color>,--P){result:radial-gradient(${size} at var(--P),var(--C),${STOPS.map(([a, p]) => `oklab(from var(--C) l a b/${String(a).slice(1)})${p}%`).join(",")},#0000)}` +
			`@function --c(--N,--I){result:--g(${col},${pos})}`
		: `@function --c(--N,--I){result:radial-gradient(${size} at ${pos},${col},#0000)}`;
	return `${fn}${sel}{background:${Array.from({ length: W * H }, (_, i) => `--c(${word(Math.floor(i / CPW))},${i})`).join(",")}}`;
}
