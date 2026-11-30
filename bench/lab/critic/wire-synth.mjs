// Synthetic companion of wire.mjs: which way of writing B payload bits costs least on the wire?
//   bun bench/lab/critic/wire-synth.mjs [--n 48]
// (1) uniform random payloads of 53/106/159/212 bits written with different carriers / arrangements
// (2) "transport compressor as entropy coder": one decimal digit per coefficient with a peaked distribution
//     (what an entropy-constrained scalar quantiser would emit) against the same information packed densely.
import { marginal } from "./wire.mjs";

const args = process.argv.slice(2);
const N = args.includes("--n") ? Number(args[args.indexOf("--n") + 1]) : 48;
let seed = 12345;
const rand = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const randBig = (bits) => { let v = 0n; for (let i = 0; i < bits; i++) v = (v << 1n) | (rand() < 0.5 ? 1n : 0n); return v; };
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const A90 = Array.from({ length: 90 }, (_, i) => String.fromCharCode(35 + i)).join("").replace("&", "!").replace("<", "~"); // 90 printable ASCII without quote/amp/lt
const toBase = (v, alphabet, len) => { const b = BigInt(alphabet.length); let s = ""; for (let i = 0; i < len; i++) { s = alphabet[Number(v % b)] + s; v /= b; } return s; };
const words = (bits) => Array.from({ length: bits / 53 }, () => String(randBig(53)));
const row = (label, bits, make, reps = 3) => {
	const acc = { raw: 0, br11: 0, br5: 0, gz9: 0 };
	for (let r = 0; r < reps; r++) {
		const items = Array.from({ length: N }, (_, i) => ({ name: `img${String(i).padStart(3, "0")}`, attrs: make(bits), inner: "", wrapper: false }));
		const m = marginal(items, "img");
		for (const k of Object.keys(acc)) acc[k] += m[k] / reps;
	}
	console.log(`${label.padEnd(44)} ${String(bits).padStart(4)}b H ${(bits / 8).toFixed(1).padStart(5)}  raw ${acc.raw.toFixed(1).padStart(6)}  br11 ${acc.br11.toFixed(1).padStart(6)} (${(acc.br11 / (bits / 8)).toFixed(2)}xH)  br5 ${acc.br5.toFixed(1).padStart(6)}  gz9 ${acc.gz9.toFixed(1).padStart(6)} (${(acc.gz9 / (bits / 8)).toFixed(2)}xH)`);
};

console.log(`--- (1) uniform payloads, ${N} images, marginal bytes per image ---`);
for (const bits of [53, 106, 159, 212]) {
	const k = bits / 53;
	const names = ["a", "b", "c", "d"];
	row('l="N[,N…]" decimal list', bits, (b) => `l="${words(b).join(",")}"`);
	row("l=N[,N…] unquoted", bits, (b) => `l=${words(b).join(",")}`);
	row('data-l="N[,N…]"', bits, (b) => `data-l="${words(b).join(",")}"`);
	row('style="--l:N[;--m:N…]"', bits, (b) => `style="${words(b).map((w, i) => `--${names[i]}:${w}`).join(";")}"`);
	if (k > 1) row('a="N" b="N" … separate attributes', bits, (b) => words(b).map((w, i) => `${names[i]}="${w}"`).join(" "));
	row('l="--q(N[,N…])" function call', bits, (b) => `l="--q(${words(b).join(",")})"`);
	row('hex8 list l="#xxxxxxxx,…"', bits, (b) => `l="${toBase(randBig(Math.ceil(b / 32) * 32), "0123456789abcdef", Math.ceil(b / 32) * 8).match(/.{8}/g).map((h) => `#${h}`).join(",")}"`);
	row('base64url string s="…" (6 bit/char)', bits, (b) => `s="${toBase(randBig(b), B64, Math.ceil(b / 6))}"`);
	row('90-char ASCII string s="…" (6.49 bit/char)', bits, (b) => `s="${toBase(randBig(b), A90, Math.ceil(b / Math.log2(90)))}"`);
	console.log("");
}

console.log("--- (2) one decimal digit per coefficient, peaked distribution, vs dense packing of the same information ---");
// K coefficients; digit = clamp(round(laplace/step)) + 5 (0 is coded as '5'); entropy H per digit is measured
function laplace() { const u = rand() - 0.5; return -Math.sign(u) * Math.log(1 - 2 * Math.abs(u)); }
for (const [K, step] of [[16, 2.2], [16, 1.2], [32, 2.2], [32, 1.2], [48, 3], [48, 1.6], [64, 3]]) {
	const hist = new Float64Array(10);
	const draw = () => Math.max(1, Math.min(9, Math.round(laplace() / step) + 5));
	for (let i = 0; i < 200000; i++) hist[draw()]++;
	let H = 0;
	for (const c of hist) if (c) H -= (c / 200000) * Math.log2(c / 200000);
	const bits = Math.round(H * K);
	const zero = hist[5] / 200000;
	const acc = { raw: 0, br11: 0, br5: 0, gz9: 0 };
	const reps = 3;
	for (let r = 0; r < reps; r++) {
		// 16 digits per word so that each word is an exact float64 integer; leading digit never 0 (digits are 1..9)
		const items = Array.from({ length: N }, (_, i) => ({ name: `img${String(i).padStart(3, "0")}`, attrs: `l="${Array.from({ length: K }, draw).join("").match(/.{1,16}/g).join(",")}"`, inner: "", wrapper: false }));
		const m = marginal(items, "img");
		for (const k of Object.keys(acc)) acc[k] += m[k] / reps;
	}
	console.log(`K=${String(K).padStart(2)} digits, P(zero)=${zero.toFixed(2)}, H=${H.toFixed(2)} bit/digit -> ${(bits / 8).toFixed(1).padStart(5)} B info | raw ${acc.raw.toFixed(1).padStart(5)}  br11 ${acc.br11.toFixed(1).padStart(5)} (${(acc.br11 * 8 / K).toFixed(2)} bit/digit, ${(acc.br11 / (bits / 8)).toFixed(2)}xH)  br5 ${acc.br5.toFixed(1).padStart(5)}  gz9 ${acc.gz9.toFixed(1).padStart(5)} (${(acc.gz9 / (bits / 8)).toFixed(2)}xH)`);
}
