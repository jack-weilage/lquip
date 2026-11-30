// Reference point, NOT CSS-only (breaks the "no per-image data URL" rule): the classic inline
// tiny-image LQIP that HN commenters proposed instead. A WebP with 24 px on the longest side at
// quality 30, base64 in the style attribute, upscaled by the browser's bilinear filter.
export const id = "lab-priorart-ref-datauri-webp-24";
export const description = "REFERENCE, not CSS-only: 24px WebP q30 as base64 data URL background (browser bilinear upscale)";
export const css = "";
export async function encode(imagePath, { sharp }) {
	const buffer = await sharp(imagePath).resize({ width: 24, height: 24, fit: "inside" }).webp({ quality: 30, effort: 6, smartSubsample: true }).toBuffer();
	return { style: `background:url(data:image/webp;base64,${buffer.toString("base64")}) 0 0/100% 100%` };
}
