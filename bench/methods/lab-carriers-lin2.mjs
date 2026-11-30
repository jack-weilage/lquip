// "Payload IS the gradient argument list": l="60deg,#abc,#def,#123,#456" -> linear-gradient(attr(l type(*))).
// The decoder is one declaration; the encoder least-squares fits K evenly spaced stops for the best of 12 angles.
import { fitColours, hex3, loadPixels, q16, sse } from "../lab/carriers/fit.mjs";

export const id = "lab-carriers-lin2";
export const description = "zero-decode: l=\"<angle>,#rgb×2\" pasted into linear-gradient() via attr(l type(*))";
export const K = 2;
export const bits = 4 + 12 * K;
export const css = `[l]{background:linear-gradient(attr(l type(*)))}`;

export function fitLinear(px, K) {
	let best;
	for (let deg = 0; deg < 180; deg += 15) {
		const th = (deg * Math.PI) / 180;
		const W = px.aspect, H = 1;
		const len = Math.abs(W * Math.sin(th)) + Math.abs(H * Math.cos(th));
		const basis = (x, y) => {
			const X = ((x + 0.5) / px.w - 0.5) * W, Y = ((y + 0.5) / px.h - 0.5) * H;
			const t = Math.max(0, Math.min(1, 0.5 + (X * Math.sin(th) - Y * Math.cos(th)) / len)) * (K - 1);
			const i = Math.min(K - 2, Math.floor(t)), f = t - i;
			const b = new Array(K).fill(0); b[i] = 1 - f; b[i + 1] = f; return b;
		};
		const colours = fitColours(px, K, basis).map((c) => q16(c).map((v) => v * 17));
		const err = sse(px, K, basis, colours);
		if (!best || err < best.err) best = { err, deg, colours };
	}
	return best;
}
export async function encode(imagePath, { sharp }) {
	const px = await loadPixels(sharp, imagePath);
	const best = fitLinear(px, K);
	return { attrs: { l: `${best.deg}deg,${best.colours.map(hex3).join(",")}` } };
}
