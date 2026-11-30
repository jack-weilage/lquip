// Factory: K-stop fitted linear gradient, packed into ONE decimal number in attribute `l` (mixed radix:
// angle index (12) then K colours of 16×16×16 sRGB levels). Same pixels as lab-carriers-lin{K}, fewer bytes.
import { loadPixels, q16 } from "./fit.mjs";
import { fieldCss, packFields } from "./pack.mjs";
import { fitLinear } from "../../methods/lab-carriers-lin4.mjs";

export function makeLinDec(K) {
	const proto = packFields([{ value: 0, radix: 12 }, ...Array.from({ length: K }, () => ({ value: 0, radix: 4096 }))]);
	if (proto.numbers.length !== 1) throw new Error("does not fit one number");
	// --c(n, divisor): 12-bit colour field -> rgb(); --f: generic mixed-radix field.
	const stops = proto.layout.slice(1).map((f) => `--c(var(--n),${f.divisor})`).join(",");
	const css = `@function --f(--n,--d,--m){result:mod(round(down,var(--n)/var(--d)),var(--m))}@function --c(--n,--d){result:rgb(calc(--f(var(--n),var(--d),16)*17) calc(--f(var(--n),calc(var(--d)*16),16)*17) calc(--f(var(--n),calc(var(--d)*256),16)*17))}[l]{--n:attr(l type(*));background:linear-gradient(calc(mod(var(--n),12)*15deg),${stops})}`;
	async function encode(imagePath, { sharp }) {
		const px = await loadPixels(sharp, imagePath);
		const best = fitLinear(px, K);
		const fields = [{ value: best.deg / 15, radix: 12 }, ...best.colours.map((c) => { const [r, g, b] = q16(c); return { value: r + 16 * g + 256 * b, radix: 4096 }; })];
		return { attrs: { l: packFields(fields).numbers[0].toString() } };
	}
	return { css, encode, bits: Math.ceil(Math.log2(12) + 12 * K) };
}
export { fieldCss };
