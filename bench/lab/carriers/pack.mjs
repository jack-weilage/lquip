// Mixed-radix packer for decimal-number carriers, plus the CSS that extracts every field.
//
// A CSS <number> substituted as raw tokens (unregistered custom property, or attr(x type(*))) is evaluated in
// float64, so one decimal literal carries 53 exact bits. Fields need not be powers of two: field k with radix m_k
// is read as  mod(round(down, N / D_k), m_k)  with D_k = product of the radices packed before it.
//
// packFields([{value, radix}, ...], {sorted}) -> { numbers: [BigInt...], layout: [{number, divisor, radix}] }
//   sorted=true makes the numbers strictly ascending so ONE comma list ("A,B" / "A,B,C") can be split in CSS with
//   min() / clamp() / max(). Number j gets an offset that is a multiple of its own radix product (so mod() ignores
//   it) and exceeds the largest possible value of number j-1.
const LIMIT = 1n << 53n;
export function packFields(fields, { sorted = false, cap = sorted ? 1n << 51n : LIMIT } = {}) {
	const groups = [{ mult: 1n, value: 0n }];
	const layout = [];
	for (const f of fields) {
		const radix = BigInt(f.radix);
		let g = groups[groups.length - 1];
		if (g.mult * radix > cap) { g = { mult: 1n, value: 0n }; groups.push(g); }
		layout.push({ number: groups.length - 1, divisor: g.mult, radix: f.radix });
		g.value += BigInt(f.value) * g.mult;
		g.mult *= radix;
	}
	let prevMax = -1n;
	const numbers = groups.map((g) => {
		const offset = sorted && prevMax >= 0n ? (prevMax / g.mult + 1n) * g.mult : 0n;
		prevMax = offset + g.mult - 1n;
		if (prevMax >= LIMIT) throw new Error("sorted packing exceeds 2^53; lower cap");
		return g.value + offset;
	});
	return { numbers, layout };
}
/** CSS expression for a field; `ref(j)` gives the CSS for number j, e.g. j => `var(--n${j})`. */
export function fieldCss({ number, divisor, radix }, ref) {
	return divisor === 1n ? `mod(${ref(number)},${radix})` : `mod(round(down,${ref(number)}/${divisor}),${radix})`;
}
/** References for a comma list split with min()/clamp()/max() (1–3 ascending numbers). */
export const sortedRefs = (count, src = "attr(l type(*))") => (j) => (count === 1 ? src : j === 0 ? `min(${src})` : j === count - 1 ? `max(${src})` : `clamp(${src})`);
