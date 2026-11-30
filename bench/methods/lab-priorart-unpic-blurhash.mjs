// Prior art (inline-CSS family, no shared decoder): @unpic/placeholder blurhashToCssGradients.
// A BlurHash (4x3 components) is decoded server-side to a 4x3 pixel grid and emitted as twelve
// `radial-gradient(at X% Y%, #hex, #00000000 50%)` layers sorted brightest-first, exactly as
// unpic-placeholder's pixelsToCssGradients does. Everything is per-image markup; decoder CSS is empty.
// (MoritzGruber/blurhash-to-css-gradient is the same code path.)
import { blurhashDecode, blurhashEncode, hex2 } from "../lab/priorart/lib.mjs";

export const id = "lab-priorart-unpic-blurhash";
export const description = "unpic-placeholder: BlurHash 4x3 -> 12 inline radial-gradients (no shared decoder, ~0.6 kB/img)";
export const bits = null;
export const css = "";

const COLUMNS = 4;
const ROWS = 3;

export async function encode(imagePath, { sharp }) {
	const { data, info } = await sharp(imagePath).resize({ width: 32, height: 32, fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	const hash = blurhashEncode(data, info.width, info.height, 3, 4, 3);
	const pixels = blurhashDecode(hash, COLUMNS, ROWS);
	const cells = [];
	for (let j = 0; j < COLUMNS * ROWS; j++) {
		const [r, g, b] = pixels.subarray(j * 3, j * 3 + 3);
		cells.push({ r, g, b, luminance: 0.299 * r + 0.587 * g + 0.114 * b, col: j % COLUMNS, row: Math.floor(j / COLUMNS) });
	}
	cells.sort((a, b) => b.luminance - a.luminance);
	const pct = (n) => (n === 0 ? "0" : `${n}%`);
	const layers = cells.map(
		({ r, g, b, col, row }) =>
			`radial-gradient(at ${pct(Math.round((col / (COLUMNS - 1)) * 100))} ${pct(Math.round((row / (ROWS - 1)) * 100))},#${hex2(r)}${hex2(g)}${hex2(b)},#00000000 50%)`,
	);
	return { style: `background-image:${layers.join(",")}` };
}
