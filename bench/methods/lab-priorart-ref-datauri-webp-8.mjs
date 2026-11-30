// Reference point, NOT CSS-only (breaks the "no per-image data URL" rule): the classic inline
// tiny-image LQIP that HN commenters proposed instead. A WebP with 8 px on the longest side at
// quality 50, base64 in the style attribute, upscaled by the browser's bilinear filter.
export const id = "lab-priorart-ref-datauri-webp-8";
export const description = "REFERENCE, not CSS-only: 8px WebP q50 as base64 data URL background (browser bilinear upscale)";
export const css = "";
export async function encode(imagePath, { sharp }) {
	const buffer = await sharp(imagePath).resize({ width: 8, height: 8, fit: "inside" }).webp({ quality: 50, effort: 6, smartSubsample: true }).toBuffer();
	return { style: `background:url(data:image/webp;base64,${buffer.toString("base64")}) 0 0/100% 100%` };
}
