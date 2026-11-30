// p03: refined alpha-keyed filter: keeps border-radius / transparent regions, tested at DPR 1 and 2.
import sharp from "sharp";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
export const keyFilter2 = (sx, sy) => {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg"><filter id="f" color-interpolation-filters="sRGB" primitiveUnits="objectBoundingBox" x="0" y="0" width="1" height="1">`
		+ `<feGaussianBlur stdDeviation="${sx} ${sy}"/><feComponentTransfer result="b"><feFuncA type="linear" slope="999"/></feComponentTransfer>` // blurred + edge-renormalised, opaque
		+ `<feComponentTransfer in="SourceAlpha" result="m"><feFuncA type="linear" slope="1.25"/></feComponentTransfer>` // where the element paints at all
		+ `<feComposite in="b" in2="m" operator="in" result="p"/>` // placeholder = blur clipped to the element's own shape
		+ `<feComponentTransfer in="SourceGraphic"><feFuncA type="linear" slope="5" intercept="-4"/></feComponentTransfer>` // keep only (nearly) opaque source pixels
		+ `<feComposite in2="p"/></filter></svg>`;
	return `url('data:image/svg+xml,${svg.replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/"/g, "%22")}#f')`;
};
if (import.meta.main) {
	const W = 200, H = 100;
	const noise = Buffer.alloc(W * H * 3);
	let s = 12345;
	for (let i = 0; i < noise.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; noise[i] = (s >> 16) & 255; }
	const noisePng = `data:image/png;base64,${(await sharp(noise, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer()).toString("base64")}`;
	const hard = "linear-gradient(90deg,rgb(200 40 40/.8) 50%,rgb(40 40 200/.8) 0)";
	const F = keyFilter2(0.08, 0.08);
	console.log("filter url bytes:", F.length);
	const browser = await chromium.launch();
	for (const dpr of [1, 2]) {
		const page = await browser.newPage({ viewport: { width: 700, height: 400 }, deviceScaleFactor: dpr });
		await page.setContent(`<!doctype html><style>html,body{margin:0;background:#0f0}img{position:absolute;width:200px;height:100px;background:${hard};filter:${F}}</style>
<img src="${BLANK}" style="left:0;top:0">
<img src="${noisePng}" style="left:0;top:110px">
<img src="${BLANK}" style="left:220px;top:0;border-radius:40px">
<img src="${noisePng}" style="left:220px;top:110px;border-radius:40px">
<img src="${noisePng}" style="left:440px;top:110px;border-radius:40px;filter:none">`);
		await page.waitForTimeout(200);
		const png = await page.screenshot({ type: "png" });
		if (dpr === 1) await sharp(png).toFile(new URL("./out-p03.png", import.meta.url).pathname);
		const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
		const px = (x, y) => { const i = (y * dpr * info.width + x * dpr) * 3; return [data[i], data[i + 1], data[i + 2]]; };
		console.log(`dpr ${dpr}: blank row y=50:`, [0, 50, 90, 100, 110, 150, 199].map((x) => px(x, 50).join("/")).join("  "));
		console.log(`  rounded blank corner (222,2):`, px(222, 2), " centre:", px(320, 50), " | rounded loaded corner (222,112):", px(222, 112));
		if (dpr === 1) {
			let maxd = 0, nd = 0;
			for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = px(x, 110 + y); for (let c = 0; c < 3; c++) { const d = Math.abs(p[c] - noise[(y * W + x) * 3 + c]); if (d) nd++; maxd = Math.max(maxd, d); } }
			console.log(`  identity on loaded opaque image: max abs diff ${maxd}, differing ${nd}`);
			// rounded loaded vs unfiltered rounded loaded
			let md = 0, cnt = 0;
			for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = px(220 + x, 110 + y), b = px(440 + x, 110 + y); for (let c = 0; c < 3; c++) { const d = Math.abs(a[c] - b[c]); if (d > 0) cnt++; md = Math.max(md, d); } }
			console.log(`  rounded loaded: filtered vs unfiltered max diff ${md}, differing samples ${cnt}`);
		}
		await page.close();
	}
	await browser.close();
}
