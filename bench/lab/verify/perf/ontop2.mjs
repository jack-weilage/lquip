// Follow-up to ontop.mjs: when is the placeholder background dropped under an opaque JPEG?
// Chromium skips an <img>'s background when the image is known to be opaque, but for lazily decoded images that is only
// known after the first decode, and nothing repaints the element then. Variants (100 placeholders + JPEGs, scroll 5x1000):
//   A  as loaded            B  after forcing a repaint of every placeholder (outline toggled via a body class)
//   C  after a reload of the same page (images come from the memory cache)
// bun ontop2.mjs <reps> [ids...] -> out/ontop2.jsonl
import { appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, HERE, BENCH, loadMethod, pageHtml, writePage, traced, summarize, idle, waitContent } from "./lib.mjs";
const reps = +(process.argv[2] ?? 3);
const ids = process.argv.length > 3 ? process.argv.slice(3) : ["none", "baseline", "lab-tclow-dct-d10"];
const corpus = join(BENCH, "images", "corpus");
const jpgs = readdirSync(corpus).filter((f) => /^(kodim(0[1235678]|1[1-6]|2[0-4])|p-land-\d+)\./.test(f)).map((f) => `file://${join(corpus, f)}`);
const browser = await chromium.launch();
const out = join(HERE, "out", "ontop2.jsonl");
const scroll = async (page) => {
	const { events } = await traced(browser, page, async () => { for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 1000); await idle(page, 400); } });
	const s = summarize(events);
	return { paintCpu: s.paint.cpuMs, rasterCpu: s.raster.cpuMs, rasterN: s.raster.count };
};
for (let rep = 0; rep < reps; rep++) {
	for (const id of ids) {
		const m = await loadMethod(id);
		const url = writePage(pageHtml(m, 100, { cols: 5, src: (i) => jpgs[i % jpgs.length], extraCss: "body.rp .w{outline:1px solid transparent}" }), `top2-${id}`);
		for (const variant of ["A", "B", "C"]) {
			const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 });
			await page.goto(url);
			await waitContent(page);
			await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
			await idle(page, 600);
			if (variant === "B") { await page.evaluate(() => document.body.classList.add("rp")); await idle(page, 600); }
			if (variant === "C") { await page.reload(); await waitContent(page); await idle(page, 800); }
			const r = await scroll(page);
			appendFileSync(out, `${JSON.stringify({ id, rep, variant, ...r })}\n`);
			console.log(id.padEnd(22), variant, `scroll paint ${r.paintCpu.toFixed(1).padStart(6)} raster ${r.rasterCpu.toFixed(0).padStart(5)} ms (${r.rasterN} tasks)`);
			await page.context().close();
		}
	}
}
await browser.close();
