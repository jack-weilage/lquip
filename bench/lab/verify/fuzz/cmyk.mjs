import sharp from "sharp";
const p = new URL("./edge/cmyk.jpg", import.meta.url).pathname;
const a = await sharp(p).raw().toBuffer({ resolveWithObject: true });
const b = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const c = await sharp(p).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
const d = await sharp(p, { autoOrient: true }).resize({ width: 64, height: 64, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const r = await sharp(new URL("./edge/rgb-reference.jpg", import.meta.url).pathname).raw().toBuffer({ resolveWithObject: true });
const px = (x) => [...x.data.subarray(0, x.info.channels)];
console.log("raw:", a.info.channels, a.info.space, px(a), "| ensureAlpha:", b.info.channels, b.info.space, px(b), "| srgb:", c.info.channels, px(c), "| method pipeline:", d.info.channels, d.info.space, px(d), "| rgb reference first px:", px(r));
// alpha range of the method pipeline's 4th channel for the CMYK file
let lo = 255, hi = 0; for (let i = 3; i < d.data.length; i += 4) { lo = Math.min(lo, d.data[i]); hi = Math.max(hi, d.data[i]); }
console.log("4th channel range in the method pipeline:", lo, hi);
