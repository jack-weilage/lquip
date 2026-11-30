// p05: dithering / banding / precision of Chromium gradients and layered compositing; cross-fade; inset shadow profile.
import { BLANK_GIF, done, shot } from "./probe.mjs";
const W = 384;
const div = (style, h = 20) => `<div style="width:${W}px;height:${h}px;${style}"></div>`;
const rowStats = (r, y, ch = 0) => {
	const v = []; for (let x = 0; x < r.w; x++) v.push(r.px(x, y)[ch]);
	let rev = 0; for (let x = 1; x < v.length; x++) if (v[x] < v[x - 1]) rev++;
	return { distinct: new Set(v).size, reversals: rev, first: v[0], last: v[v.length - 1] };
};
{
	const r = await shot([
		div("background:linear-gradient(90deg,rgb(100 100 100),rgb(110 110 110))"), // 0: shallow opaque gradient
		div("background:linear-gradient(90deg,rgb(100 100 100),rgb(110 110 110));background-size:100% 100%"),
		div("background:linear-gradient(90deg,#646464 50%,#6e6e6e 0)"), // 2: hard stop
		div("background:linear-gradient(90deg,rgb(100.5 100.5 100.5),rgb(100.5 100.5 100.5))"), // 3: flat non-integer gradient
		div("background:rgb(100.5 100.5 100.5)"), // 4: flat non-integer solid
		div("background:linear-gradient(90deg,rgb(0 0 0/.02),rgb(0 0 0/.06)) #808080"), // 5: low-alpha gradient over grey
		div("background:radial-gradient(100% 100% at 50% 50%,#808080,#0000) #646464"), // 6
		div("background:linear-gradient(90deg in oklab,rgb(100 100 100),rgb(110 110 110))"), // 7
	].join(""), { clip: { x: 0, y: 0, width: W, height: 160 } });
	console.log("shallow gradient 100->110 :", JSON.stringify(rowStats(r, 10)), " (reversals > 0 => dithered)");
	const two = []; for (let y = 2; y < 18; y++) two.push(r.px(190, y)[0]);
	console.log("  same x=190, rows 2..17    :", two.join(","));
	console.log("hard stop                 :", JSON.stringify(rowStats(r, 50)));
	const flat = new Map(); for (let y = 62; y < 78; y++) for (let x = 0; x < W; x++) { const k = r.px(x, y)[0]; flat.set(k, (flat.get(k) ?? 0) + 1); }
	console.log("flat 100.5 gradient values:", JSON.stringify([...flat]), "| flat 100.5 solid:", r.px(10, 90)[0]);
	console.log("low-alpha black gradient  :", JSON.stringify(rowStats(r, 110)));
	console.log("oklab shallow gradient    :", JSON.stringify(rowStats(r, 150)));
}
{
	// identical gradients under `difference` -> 0 if the dither pattern is position-only; N stacked alpha layers drift
	const g = "linear-gradient(90deg,rgb(40 40 40),rgb(200 200 200))";
	const g2 = "linear-gradient(90deg,rgb(40 40 40),rgb(201 201 201))";
	const many = (n, a) => Array.from({ length: n }, () => `linear-gradient(rgb(255 255 255/${a}),rgb(255 255 255/${a}))`).join(",");
	const r = await shot([
		div(`background:${g},${g};background-blend-mode:difference,normal`),
		div(`background:${g2},${g};background-blend-mode:difference,normal`),
		div(`background:${many(50, 0.01)} #000`),
		div(`background:${many(20, 0.05)} #000`),
		div(`background:-webkit-cross-fade(linear-gradient(90deg,#000,#fff),linear-gradient(#f00,#f00),50%)`),
		div(`background:-webkit-cross-fade(-webkit-cross-fade(linear-gradient(#f00,#f00),linear-gradient(#00f,#00f),50%),linear-gradient(#0f0,#0f0),50%)`),
		div(`background:-webkit-cross-fade(linear-gradient(90deg,#000,#fff),linear-gradient(90deg,#0000,#0000),50%) #00f`),
	].join(""), { clip: { x: 0, y: 0, width: W, height: 140 }, evaluate: `[...document.querySelectorAll("div")].slice(4).map(d=>getComputedStyle(d).backgroundImage.slice(0,40))` });
	const d1 = new Set(), d2 = new Map();
	for (let x = 0; x < W; x++) { d1.add(r.px(x, 10)[0]); const k = r.px(x, 30)[0]; d2.set(k, (d2.get(k) ?? 0) + 1); }
	console.log("difference of identical gradients -> values", [...d1].join(","));
	console.log("difference of 40..200 vs 40..201 gradients -> value histogram", JSON.stringify([...d2]), "(ideal: ramp 0..1)");
	console.log("50 x white@1% over black: got", r.px(10, 50)[0], "ideal", (255 * (1 - 0.99 ** 50)).toFixed(1), "| 20 x white@5%: got", r.px(10, 70)[0], "ideal", (255 * (1 - 0.95 ** 20)).toFixed(1));
	console.log("cross-fade(gradient, red, 50%): x=0", r.px(1, 90), "x=mid", r.px(192, 90), "x=end", r.px(382, 90), "| nested cross-fade:", r.px(10, 110), "| fade with transparent over blue:", r.px(1, 130), r.px(382, 130), "computed:", r.evald);
}
{
	// inset box-shadow edge profile on a bare img (blur radius 40px => gaussian sigma 20px)
	const r = await shot(`<img src="${BLANK_GIF}" style="display:block;width:384px;height:100px;background:#000;box-shadow:inset 392px 0 40px -200px #fff">`, { clip: { x: 0, y: 0, width: W, height: 100 } });
	const erf = (x) => { const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); };
	let maxd = 0;
	const xs = [152, 172, 182, 192, 202, 212, 232];
	for (let x = 100; x < 284; x++) { const want = 255 * 0.5 * (1 - erf((x + 0.5 - 192) / (20 * Math.SQRT2))); maxd = Math.max(maxd, Math.abs(want - r.px(x, 50)[0])); }
	console.log("inset shadow edge at x=192 blur 40px:", xs.map((x) => `${x}:${r.px(x, 50)[0]}`).join(" "), "| max deviation from erf(sigma=20px):", maxd.toFixed(1));
}
await done();
