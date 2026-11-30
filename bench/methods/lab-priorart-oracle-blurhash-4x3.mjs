// Calibration oracle (NOT CSS): a real BlurHash with 4x3 components (28 base83 chars), decoded
// properly at full size. Shows what a perfect CSS BlurHash decoder could reach at that payload.
import sharp from "sharp";
import { blurhashDecode, blurhashEncode } from "../lab/priorart/lib.mjs";

export const id = "lab-priorart-oracle-blurhash-4x3";
export const description = "calibration: BlurHash 4x3 components (28 chars), true decode (not CSS)";
export async function renderPixels(imagePath, width, height) {
	const { data, info } = await sharp(imagePath).resize({ width: 64, height: 64, fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	const portrait = info.height > info.width;
	const hash = blurhashEncode(data, info.width, info.height, 3, portrait ? 3 : 4, portrait ? 4 : 3);
	const w = Math.round(width / 4);
	const h = Math.round(height / 4);
	return sharp(Buffer.from(blurhashDecode(hash, w, h)), { raw: { width: w, height: h, channels: 3 } }).resize({ width, height, fit: "fill", kernel: "cubic" });
}
