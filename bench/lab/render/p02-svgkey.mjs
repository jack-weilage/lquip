// p02: alpha-keyed SVG filter on a bare <img>: blur the (semi-transparent) placeholder background,
// leave fully opaque loaded pixels untouched.
import sharp from "sharp";
import { BLANK_GIF, done, shot } from "./probe.mjs";

const filt = (inner, attrs = "") => `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg"><filter id="f" ${attrs}>${inner}</filter></svg>`).replace(/'/g, "%27")}#f')`;
// version A: user-space blur
const A = filt(`<feGaussianBlur stdDeviation="16"/><feComponentTransfer result="b"><feFuncA type="linear" slope="999"/></feComponentTransfer><feComponentTransfer in="SourceGraphic"><feFuncA type="linear" slope="2" intercept="-1"/></feComponentTransfer><feComposite in2="b"/>`, `color-interpolation-filters="sRGB" x="0" y="0" width="1" height="1"`);
// version B: bbox-relative blur
const B = filt(`<feGaussianBlur stdDeviation="0.08 0.08"/><feComponentTransfer result="b"><feFuncA type="linear" slope="999"/></feComponentTransfer><feComponentTransfer in="SourceGraphic"><feFuncA type="linear" slope="2" intercept="-1"/></feComponentTransfer><feComposite in2="b"/>`, `color-interpolation-filters="sRGB" primitiveUnits="objectBoundingBox" x="0" y="0" width="1" height="1"`);

// noise test image (opaque), to check identity
const W = 200, H = 100;
const noise = Buffer.alloc(W * H * 3);
let s = 12345;
for (let i = 0; i < noise.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; noise[i] = s >> 16 & 255; }
const noisePng = `data:image/png;base64,${(await sharp(noise, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer()).toString("base64")}`;

const hard = "linear-gradient(90deg,rgb(200 40 40/.5) 50%,rgb(40 40 200/.5) 0)";
const html = `
<img src="${BLANK_GIF}" style="position:absolute;left:0;top:0;width:200px;height:100px;background:${hard};filter:${A}">
<img src="${BLANK_GIF}" style="position:absolute;left:0;top:110px;width:200px;height:100px;background:${hard};filter:${B}">
<img src="${BLANK_GIF}" style="position:absolute;left:0;top:220px;width:400px;height:100px;background:${hard};filter:${B}">
<img src="${noisePng}" style="position:absolute;left:0;top:330px;width:200px;height:100px;background:${hard};filter:${A}">
<img src="${noisePng}" style="position:absolute;left:0;top:440px;width:200px;height:100px;background:${hard};filter:${B}">
<img src="${noisePng}" style="position:absolute;left:220px;top:440px;width:200px;height:100px;border-radius:30px;background:${hard};filter:${B}">
`;
const r = await shot(html, { save: new URL("./out-p02.png", import.meta.url).pathname });
const row = (y, w = 200) => [0, 10, 50, 80, 90, 95, 100, 105, 110, 120, 150, 190, 199].map((x) => r.px(Math.round(x * w / 200), y).join("/")).join("  ");
console.log("errors", r.errors);
console.log("A blank  y=50 :", row(50));
console.log("A blank  y=2  :", row(2));
console.log("B blank  y=160:", row(160));
console.log("B wide   y=270:", row(270, 400));
// identity check
for (const [name, top] of [["A", 330], ["B", 440]]) {
	let maxd = 0, nd = 0;
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = r.px(x, top + y); for (let c = 0; c < 3; c++) { const d = Math.abs(p[c] - noise[(y * W + x) * 3 + c]); if (d) nd++; maxd = Math.max(maxd, d); } }
	console.log(`identity ${name}: max abs diff ${maxd}, differing samples ${nd}/${W * H * 3}`);
}
await done();
