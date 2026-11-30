// p07: does backdrop-filter accept an SVG filter by data: URL (bbox-relative sigma, edge-renormalised)?
import { BLANK_GIF, done, shot, solidPng } from "./probe.mjs";
const svg = `<svg xmlns="http://www.w3.org/2000/svg"><filter id="f" color-interpolation-filters="sRGB" primitiveUnits="objectBoundingBox" x="0" y="0" width="1" height="1"><feGaussianBlur stdDeviation=".08 .08"/><feComponentTransfer><feFuncA type="linear" slope="999"/></feComponentTransfer></filter></svg>`;
const F = `url('data:image/svg+xml,${svg.replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/"/g, "%22")}#f')`;
const hard = "linear-gradient(90deg,rgb(200 40 40) 50%,rgb(40 40 200) 0)";
const red = await solidPng(0, 255, 0, 8, 8);
const r = await shot(`
<div style="position:absolute;left:0;top:0;width:200px;height:100px;background:${hard}"><img src="${BLANK_GIF}" style="display:block;width:100%;height:100%;backdrop-filter:${F}"></div>
<div style="position:absolute;left:0;top:110px;width:400px;height:100px;background:${hard}"><img src="${BLANK_GIF}" style="display:block;width:100%;height:100%;backdrop-filter:${F}"></div>
<div style="position:absolute;left:0;top:220px;width:200px;height:100px;background:${hard}"><img src="${BLANK_GIF}" style="display:block;width:100%;height:100%;backdrop-filter:blur(16px)"></div>
<div style="position:absolute;left:0;top:330px;width:200px;height:100px;background:${hard}"><img src="${red}" style="display:block;width:100%;height:100%;backdrop-filter:${F}"></div>`,
	{ evaluate: `CSS.supports("backdrop-filter", "url(#f)")` });
const row = (y, w = 200) => [0, 2, 50, 80, 90, 100, 110, 120, 150, 197, 199].map((x) => r.px(Math.round((x * w) / 200), y).join("/")).join("  ");
console.log("supports url():", r.evald);
console.log("backdrop url filter 200px:", row(50));
console.log("backdrop url filter 400px:", row(160, 400));
console.log("backdrop blur(16px) 200px:", row(270));
console.log("loaded child covers      :", r.px(100, 380));
await done();
