// Prior art: Freek Zijlmans' "lqip-css" (dev.to, 2025; github.com/frzi/lqip-css), verbatim decoder.
// 32 bits in one #RRGGBBAA custom property: three colours (11+11+10 bit RGB), read back with
// relative colour syntax, drawn as two eased radial gradients over a flat colour.
// Encoder as published: resize to 3x3, take top-left, centre and bottom-right pixels.
import { readFile } from "node:fs/promises";

export const id = "lab-priorart-frzi3";
export const description = "frzi/lqip-css verbatim: 32-bit #RRGGBBAA, 3 RGB colours (11/11/10 bit), 2 radial blobs over base";
export const bits = 32;
export const css = await readFile(new URL("../lab/priorart/css/frzi-lqip.css", import.meta.url), "utf8");

const q = (v, max) => Math.round((v / 255) * max);

export async function encode(imagePath, { sharp }) {
	const { data } = await sharp(imagePath).resize(3, 3, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	const at = (i) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
	const [c0, c1, c2] = [at(0), at(4), at(8)];
	const p0 = (q(c0[0], 15) << 7) | (q(c0[1], 15) << 3) | q(c0[2], 7);
	const p1 = (q(c1[0], 15) << 7) | (q(c1[1], 15) << 3) | q(c1[2], 7);
	const p2 = (q(c2[0], 7) << 7) | (q(c2[1], 15) << 3) | q(c2[2], 7);
	const combined = (BigInt(p0) << 21n) | (BigInt(p1) << 10n) | BigInt(p2);
	return { style: `--lqip:#${combined.toString(16).padStart(8, "0")}` };
}
