// Part 2: is the decode cost paid once? One settled page per method (N placeholders, viewport 1500x1000,
// 5 columns => 25 placeholders visible), then one traced window per interaction.
// bun interact.mjs <reps> [ids...]   -> out/interact.jsonl
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, HERE, METHODS, loadMethod, pageHtml, writePage, traced, summarize, idle, waitContent } from "./lib.mjs";
const reps = +(process.argv[2] ?? 3);
const ids = process.argv.length > 3 ? process.argv.slice(3) : ["flat", ...METHODS];
const N = 200;
const WAIT = +(process.env.WAIT ?? 500);
const out = join(HERE, "out", "interact.jsonl");
const extraCss = `body.t-non{scroll-margin-top:1px}body.t-inh{color:#123}body.t-var{--unrelated:1}body.hov .w:hover{outline:3px solid red;outline-offset:-3px}.loaded{scroll-margin-top:1px}`;
const browser = await chromium.launch();
const pick = (s) => ({ styleMs: s.style.ms, styleCpu: s.style.cpuMs, styleN: s.style.count, styleEl: s.styleElements, layoutMs: s.layout.ms, layoutCpu: s.layout.cpuMs, prePaintMs: s.prePaint.ms, paintMs: s.paint.ms, paintCpu: s.paint.cpuMs, paintN: s.paint.count, rasterN: s.raster.count, rasterMs: s.raster.ms, rasterCpu: s.raster.cpuMs });
async function step(page, name, fn, rec) {
	await idle(page, 150);
	const { events } = await traced(browser, page, async () => {
		await fn();
		await idle(page, WAIT);
	});
	rec[name] = pick(summarize(events));
}
for (let rep = 0; rep < reps; rep++) {
	for (const id of [...ids].sort(() => Math.random() - 0.5)) {
		const m = await loadMethod(id);
		for (const layout of ["fixed", "fluid"]) {
			const html = pageHtml(m, N, layout === "fixed" ? { cols: "auto", extraCss } : { cols: 5, fluid: true, extraCss });
			const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 });
			const rec = {};
			await page.goto(writePage(html, `int-${id}-${layout}`));
			await waitContent(page);
			await idle(page, 1200);
			if (layout === "fixed") {
				await step(page, "nothing", async () => {}, rec);
				await step(page, "bodyNonInherited", () => page.evaluate(() => document.body.classList.add("t-non")), rec);
				await step(page, "bodyInheritedColor", () => page.evaluate(() => document.body.classList.add("t-inh")), rec);
				await step(page, "bodyCustomProp", () => page.evaluate(() => document.body.classList.add("t-var")), rec);
				await step(page, "hoverNoRule", () => page.mouse.move(450, 300), rec);
				await page.mouse.move(5, 995);
				await page.evaluate(() => document.body.classList.add("hov"));
				await step(page, "hoverOutlineRule", () => page.mouse.move(450, 300), rec);
				await page.mouse.move(5, 995);
				await page.evaluate(() => document.body.classList.remove("hov")); // no :hover rule while scrolling
				await step(page, "elementClassToggle", () => page.evaluate(() => document.querySelectorAll(".w")[7].classList.add("loaded")), rec);
				await step(page, "scroll5x1000", async () => {
					for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 1000); await idle(page, WAIT); }
				}, rec);
				rec.scrollY = await page.evaluate(() => scrollY);
				await page.evaluate(() => scrollTo(0, 0));
				await idle(page, WAIT);
				await step(page, "resizeFixed", () => page.setViewportSize({ width: 1200, height: 1000 }), rec);
			} else {
				await step(page, "resizeFluid", () => page.setViewportSize({ width: 1200, height: 1000 }), rec);
			}
			appendFileSync(out, `${JSON.stringify({ id, rep, layout, rec })}\n`);
			for (const [k, v] of Object.entries(rec)) if (v && typeof v === "object") console.log(id.padEnd(32), layout, k.padEnd(20), `style ${v.styleCpu.toFixed(2).padStart(7)}ms/${String(v.styleEl).padStart(4)}el  layout ${v.layoutCpu.toFixed(2).padStart(6)}  paint ${v.paintCpu.toFixed(2).padStart(6)}  raster ${String(v.rasterN).padStart(3)} tasks ${v.rasterCpu.toFixed(1).padStart(7)}ms`);
			await page.context().close();
		}
	}
}
await browser.close();
