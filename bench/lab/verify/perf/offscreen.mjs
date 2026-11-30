// Part 3: 1000 placeholders, 30 in the viewport (1500x1200, 5 columns). How much is paid up front?
// Variants:
//   plain     all placeholders in one grid
//   cv-group  groups of 25 (5 rows) wrapped in <div style="content-visibility:auto;contain-intrinsic-size:auto 1500px auto 1000px">
//   cv-self   content-visibility:auto on every placeholder element itself
//   lazy      plain + loading="lazy" on the <img> (blank GIF src; for wrapper methods on the inner image)
// Measured: load (trace until the content frame + idle), then wheel-scroll 5 x 1000 px.
// bun offscreen.mjs <reps> [ids...]  -> out/offscreen.jsonl
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, HERE, GIF, loadMethod, pageHtml, cells, writePage, traced, summarize, firstFrame, idle, waitContent } from "./lib.mjs";
const reps = +(process.argv[2] ?? 3);
const ids = process.argv.length > 3 ? process.argv.slice(3) : ["flat", "baseline", "lab-enc20-prop", "lab-tclow-sep-d6", "lab-tclow-dct-d10", "lab-tchigh-s149-n12x8", "lab-font2-n24"];
const N = +(process.env.N ?? 1000);
const WAIT = 500;
const out = join(HERE, "out", "offscreen.jsonl");
const browser = await chromium.launch();
const pick = (s) => ({ styleCpu: s.style.cpuMs, styleMs: s.style.ms, styleEl: s.styleElements, layoutCpu: s.layout.cpuMs, prePaintCpu: s.prePaint.cpuMs, paintCpu: s.paint.cpuMs, rasterN: s.raster.count, rasterCpu: s.raster.cpuMs, parseCpu: s.parseHtml.cpuMs });
function build(m, variant) {
	if (variant === "plain") return pageHtml(m, N, { cols: 5 });
	if (variant === "lazy") return pageHtml(m, N, { cols: 5, attrs: "loading=lazy", ...(m.element === "div" ? { src: () => GIF } : {}) });
	if (variant === "cv-self") return pageHtml(m, N, { cols: 5, extraCss: ".w{content-visibility:auto;contain-intrinsic-size:300px 200px}" });
	if (variant === "cv-group") {
		const all = cells(m, N).split(/(?=<img class=w|<div class=w)/);
		let body = "";
		for (let i = 0; i < all.length; i += 25) body += `<div class="g cv">${all.slice(i, i + 25).join("")}</div>`;
		return pageHtml(m, N, { cols: 5, body, extraCss: ".cv{content-visibility:auto;contain-intrinsic-size:auto 1500px auto 1000px}" });
	}
}
for (let rep = 0; rep < reps; rep++) {
	for (const id of [...ids].sort(() => Math.random() - 0.5)) {
		const m = await loadMethod(id);
		for (const variant of ["plain", "cv-group", "cv-self", "lazy"]) {
			const page = await browser.newPage({ viewport: { width: 1500, height: 1200 }, deviceScaleFactor: 1 });
			const url = writePage(build(m, variant), `off-${id}-${variant}`);
			const rec = { id, rep, variant, n: N };
			{
				const { events } = await traced(browser, page, async () => { await page.goto(url); await waitContent(page); await idle(page, WAIT); });
				rec.load = { ...pick(summarize(events)), drawMs: firstFrame(events).drawMs };
			}
			rec.docHeight = await page.evaluate(() => document.documentElement.scrollHeight);
			{
				const { events } = await traced(browser, page, async () => { for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 1000); await idle(page, WAIT); } });
				rec.scroll = pick(summarize(events));
			}
			appendFileSync(out, `${JSON.stringify(rec)}\n`);
			const f = (v) => `style ${v.styleCpu.toFixed(1).padStart(7)}ms/${String(v.styleEl).padStart(4)}el layout ${v.layoutCpu.toFixed(1).padStart(5)} paint ${v.paintCpu.toFixed(1).padStart(5)} raster ${v.rasterCpu.toFixed(0).padStart(5)}ms/${String(v.rasterN).padStart(3)}`;
			console.log(id.padEnd(26), variant.padEnd(8), "LOAD", f(rec.load), `draw ${rec.load.drawMs?.toFixed(0)}`, "| SCROLL", f(rec.scroll), `h=${rec.docHeight}`);
			await page.context().close();
		}
	}
}
await browser.close();
