// Probe 5: the flat-colour fallback declaration (what an engine without @function keeps) paints the DC colour.
// The main declaration is removed from the stylesheet to emulate such an engine.
import { createRequire } from "node:module";
import sharp from "sharp";
import { configs } from "../configs.mjs";
import { build } from "../gen.mjs";
import { oklabToSrgb } from "../lib.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const codec = await build(configs["dct-d10-fallback"]);
const css = codec.css.replace(/background:--d\([^;]*\)\);?/, "");
if (css === codec.css) throw new Error("main declaration not found");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 100 } });
const payloads = [0, codec.total - 1, 1234567890, 4242424242, 777777777, 98765432];
await page.setContent(`<style>body{margin:0}img{display:inline-block;width:100px;height:100px}${css}</style>${payloads.map((p) => `<img l="${p}">`).join("")}`);
const shot = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
let max = 0;
payloads.forEach((p, i) => {
	const ctl = codec.controls(codec.unpack(p));
	const n = ctl.L.length - 1;
	const rgb = [0, 0, 0];
	oklabToSrgb(ctl.L[n], ctl.a[n], ctl.b[n], rgb, 0);
	const o = (50 * shot.info.width + i * 100 + 50) * 3;
	const got = [shot.data[o], shot.data[o + 1], shot.data[o + 2]];
	const d = Math.max(...got.map((v, c) => Math.abs(v - rgb[c] * 255)));
	max = Math.max(max, d);
	console.log(p, "painted", got.join(","), "model DC", rgb.map((v) => (v * 255).toFixed(1)).join(","));
});
console.log("max channel diff", max.toFixed(2), "| css with fallback", codec.css.length, "B");
await browser.close();
