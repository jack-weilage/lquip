// p01: quick empirical facts about Chromium paint behaviour relevant to LQIP rendering.
import { BLANK_GIF, done, shot, solidPng } from "./probe.mjs";
const out = {};
const red = await solidPng(255, 0, 0, 8, 8);

// --- a. inset box-shadow on <img>: under or over the image content?
{
	const r = await shot(`
<img src="${red}" style="position:absolute;left:0;top:0;width:100px;height:100px;box-shadow:inset 0 0 0 30px #00f">
<img src="${BLANK_GIF}" style="position:absolute;left:120px;top:0;width:100px;height:100px;box-shadow:inset 0 0 0 30px #00f">
<img src="${red}" style="position:absolute;left:240px;top:0;width:100px;height:100px;background:#0f0;padding:20px;box-shadow:inset 0 0 0 10px #00f">`);
	out.insetShadow = { loadedImg_at10: r.px(10, 10), loadedImg_center: r.px(50, 50), blankImg_at10: r.px(130, 10), blankImg_center: r.px(170, 50), padded_edge: r.px(245, 50), padded_pad: r.px(255, 50), padded_center: r.px(310, 70) };
}
// --- b. backdrop-filter on <img>: does it blur its own background? (expect: no, only what is behind)
{
	const hard = "linear-gradient(90deg,#000 50%,#fff 0)";
	const r = await shot(`
<img src="${BLANK_GIF}" style="position:absolute;left:0;top:0;width:200px;height:100px;background:${hard};backdrop-filter:blur(20px)">
<div style="position:absolute;left:0;top:120px;width:200px;height:100px;background:${hard}"><img src="${BLANK_GIF}" style="display:block;width:200px;height:100px;backdrop-filter:blur(20px)"></div>
<div style="position:absolute;left:0;top:240px;width:200px;height:100px;background:${hard}"><img src="${red}" style="display:block;width:200px;height:100px;backdrop-filter:blur(20px)"></div>`);
	out.backdrop = { ownBg_x95: r.px(95, 50), ownBg_x105: r.px(105, 50), parentBg_x95: r.px(95, 170), parentBg_x105: r.px(105, 170), parentBg_x100: r.px(100, 170), parentBg_edge_x1: r.px(1, 170), parentBg_edge_x198: r.px(198, 170), loaded_center: r.px(100, 290) };
}
// --- c. image-set / background-size / cross-fade / zoom: is any hard-stop gradient smoothed by scaling?
{
	const hard = "linear-gradient(90deg,#000 50%,#fff 0)";
	const cases = {
		plain: `background:${hard}`,
		imageSetLowRes: `background:image-set(${hard} 0.02x)`,
		imageSetLowRes2: `background:image-set(${hard} 0.02x) 0 0/100% 100%`,
		tinyTileStretch: `background:${hard} 0 0/2px 1px;zoom:100`,
		crossFade: `background:-webkit-cross-fade(${hard}, ${hard}, 50%)`,
		crossFadeStd: `background:cross-fade(${hard} 50%, ${hard})`,
		pixelated: `background:${hard};image-rendering:pixelated`,
		borderImage: `border-image:${hard} 1 fill / 0 / 0 stretch`,
		borderImageSlice: `border:50px solid transparent;box-sizing:border-box;border-image:${hard} 49% fill / 50px / 0 stretch`,
	};
	let html = "";
	const names = Object.keys(cases);
	names.forEach((n, i) => { html += `<div id="c${i}" style="position:absolute;left:0;top:${i * 60}px;width:200px;height:50px;${cases[n]}"></div>`; });
	const r = await shot(html, { height: names.length * 60 + 20, evaluate: `(${(() => [...document.querySelectorAll("div")].map((d) => getComputedStyle(d).backgroundImage.slice(0, 60) + " | " + getComputedStyle(d).borderImageSource.slice(0, 30))).toString()})()` });
	out.scaling = {};
	names.forEach((n, i) => {
		// transition width: count pixels in row that are neither black nor white
		let mid = 0;
		for (let x = 0; x < 200; x++) { const v = r.px(x, i * 60 + 25)[0]; if (v > 8 && v < 247) mid++; }
		out.scaling[n] = { midPixels: mid, left: r.px(20, i * 60 + 25)[0], right: r.px(180, i * 60 + 25)[0], computed: r.evald[i] };
	});
}
// --- d. which blend modes parse for background-blend-mode / mix-blend-mode
{
	const modes = ["multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity", "plus-lighter", "plus-darker", "linear-light", "add"];
	const r = await shot(`<div id=t></div>`, { evaluate: `(${((modes) => modes.map((m) => [m, CSS.supports("background-blend-mode", m), CSS.supports("mix-blend-mode", m)])).toString()})(${JSON.stringify(modes)})` });
	out.blendModes = r.evald.map(([m, b, x]) => `${m}:bg=${b ? 1 : 0},mix=${x ? 1 : 0}`).join(" ");
}
// --- e. list-item marker on img? pseudo elements on img?
{
	const r = await shot(`<style>img.m{display:list-item;margin-left:60px}img.m::marker{content:"X";color:red;font-size:40px}img.b::before{content:"";position:absolute;inset:0;background:#0f0}</style>
<img class=m src="${BLANK_GIF}" style="width:100px;height:100px;background:#eee">
<img class=b src="${BLANK_GIF}" style="position:absolute;left:300px;top:0;width:100px;height:100px;background:#eee">`, { evaluate: `[getComputedStyle(document.querySelector("img.m")).display, getComputedStyle(document.querySelector("img.m"),"::marker").content]` });
	let redPx = 0;
	for (let y = 0; y < 100; y++) for (let x = 0; x < 60; x++) { const p = r.px(x, y); if (p[0] > 200 && p[1] < 80) redPx++; }
	out.marker = { computed: r.evald, redPixelsLeftOfImg: redPx, beforeOnImg: r.px(350, 50) };
}
console.log(JSON.stringify(out, null, 1));
await done();
