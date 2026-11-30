// p04b: single-layer checks of the ridge gradients and the difference/color-dodge arithmetic.
import { done, shot } from "./probe.mjs";
import { plcos, ridgeLayerCss } from "./dct.mjs";
const W = 384, H = 256;
const cases = [
	["x u=1", 1, 0], ["x u=3", 3, 0], ["y v=2", 0, 2], ["diag 1,1", 1, 1], ["diag 2,-1", 2, -1], ["diag 3,2", 3, 2], ["diag 5,-3", 5, -3],
];
for (const [name, u, v] of cases) {
	const layer = ridgeLayerCss(u, v, "#000", "#fff");
	const r = await shot(`<div style="width:${W}px;height:${H}px;background:${layer}"></div>`, { clip: { x: 0, y: 0, width: W, height: H } });
	let sum = 0, max = 0;
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const want = 255 * (1 - plcos(Math.PI * (u * (x + 0.5) / W + v * (y + 0.5) / H))) / 2;
		const d = Math.abs(r.px(x, y)[0] - want); sum += d; if (d > max) max = d;
	}
	console.log(`${name}: mean ${(sum / W / H).toFixed(2)} max ${max.toFixed(1)}`);
}
// arithmetic: difference chain and color-dodge
const chain = (n, s) => `<div style="width:100px;height:20px;background:${Array.from({ length: n }, () => `linear-gradient(${s},${s})`).join(",")} #c8c8c8;background-blend-mode:${Array.from({ length: n }, () => "difference").join(",")}"></div>`;
const r2 = await shot(chain(1, "#0a0a0a") + chain(5, "#0a0a0a") + chain(10, "#050505") + chain(20, "rgb(2.5 2.5 2.5)") + chain(20, "color(srgb .0098 .0098 .0098)")
	+ `<div style="width:100px;height:20px;background:linear-gradient(color(srgb .5 .5 .5),color(srgb .5 .5 .5)) #404040;background-blend-mode:color-dodge"></div>`
	+ `<div style="width:100px;height:20px;background:linear-gradient(color(srgb .75 .75 .75),color(srgb .75 .75 .75)) #202020;background-blend-mode:color-dodge"></div>`
	+ `<div style="width:256px;height:20px;background:linear-gradient(color(srgb .5 .5 .5),color(srgb .5 .5 .5)),linear-gradient(90deg,#000,#808080);background-blend-mode:color-dodge"></div>`);
console.log("200-10 =", r2.px(5, 10)[0], "| 200-5*10 =", r2.px(5, 30)[0], "| 200-10*5 =", r2.px(5, 50)[0], "| 200-20*2.5 =", r2.px(5, 70)[0], "| 200-20*2.499 =", r2.px(5, 90)[0], "| dodge 64/.5 =", r2.px(5, 110)[0], "| dodge 32/.25 =", r2.px(5, 130)[0]);
const vals = new Set(); for (let x = 0; x < 256; x++) vals.add(r2.px(x, 150)[0]);
console.log("dodge(.5) over 0..128 ramp: distinct output levels", vals.size, "of 256 px; samples", [0, 64, 128, 192, 255].map((x) => r2.px(x, 150)[0]).join(","));
await done();
