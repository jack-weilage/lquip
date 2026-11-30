// Function call in the attribute: l="--q(#ccc,#p1..#p6)"; the decoder's @function receives the comma-split args.
// Render: radial centre blob over a conic ring of 6 colours (a polar 'grid'); colours solved by least squares.
import { hex3, loadPixels } from "../lab/carriers/fit.mjs";
import { fitPolar } from "../lab/carriers/models.mjs";

export const id = "lab-carriers-polar6";
export const description = "l=\"--q(#c,#p1..#p6)\": @function builds radial centre over conic ring (hex3 args)";
export const bits = 84;
const N = 6, S = 0.7;
export const css = `@function --q(--c,--a,--b,--d,--e,--f,--g){result:radial-gradient(${S * 100}% ${S * 100}%,var(--c),#0000),conic-gradient(var(--a),var(--b),var(--d),var(--e),var(--f),var(--g),var(--a))}[l]{background:attr(l type(*))}`;
export async function encode(imagePath, { sharp }) {
	const px = await loadPixels(sharp, imagePath);
	const b = fitPolar(px, N, S);
	return { attrs: { l: `--q(${hex3(b.colours[N])},${b.colours.slice(0, N).map(hex3).join(",")})` } };
}
