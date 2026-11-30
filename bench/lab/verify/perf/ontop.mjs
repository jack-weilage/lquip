// Part 2e: once the real image has loaded on top, is the placeholder background still painted and rastered?
// N=100 placeholders at 300x200, 5 columns, viewport 1500x1000. Variants:
//   ph        placeholder only (blank GIF)                         ph+jpg   placeholder + opaque JPEG on top
//   jpg       no placeholder, opaque JPEG only (reference)        ph-rm    placeholder + JPEG, payload attribute removed after load
//   ph+png    placeholder + a PNG that has an alpha channel
// Measures: paint ops in the display list of the root scrolling layer (LayerTree.snapshotCommandLog),
// and Paint / RasterTask CPU while wheel-scrolling 5 x 1000 px.
// bun ontop.mjs <reps> [ids...]  -> out/ontop.jsonl
import { appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { chromium, HERE, BENCH, TMP, loadMethod, pageHtml, writePage, traced, summarize, idle, waitContent } from "./lib.mjs";
const reps = +(process.argv[2] ?? 3);
const ids = process.argv.length > 3 ? process.argv.slice(3) : ["flat", "baseline", "lab-tclow-sep-d6", "lab-tclow-dct-d10", "lab-tchigh-s149-n12x8", "lab-font2-n24", "lab-priorart-ref-datauri-webp-16"];
const N = 100;
const WAIT = 500;
const out = join(HERE, "out", "ontop.jsonl");
const corpus = join(BENCH, "images", "corpus");
const jpgs = readdirSync(corpus).filter((f) => /^(kodim(0[1235678]|1[1-6]|2[0-4])|p-land-\d+)\./.test(f)).map((f) => `file://${join(corpus, f)}`);
// A PNG with an alpha channel (photo with 90% alpha): the foreground is not "known opaque".
const pngPath = join(TMP, "alpha.png");
await sharp(join(corpus, readdirSync(corpus).find((f) => f.startsWith("kodim23")))).resize(300, 200).ensureAlpha(0.9).png().toFile(pngPath);
const none = await loadMethod("none");
const browser = await chromium.launch();
async function opCount(page) {
	const cdp = await page.context().newCDPSession(page);
	try {
		const layersP = new Promise((r) => cdp.once("LayerTree.layerTreeDidChange", (e) => r(e.layers ?? [])));
		await cdp.send("LayerTree.enable");
		const layers = await Promise.race([layersP, new Promise((r) => setTimeout(() => r([]), 3000))]);
		const big = layers.filter((l) => l.drawsContent).sort((a, b) => b.width * b.height - a.width * a.height)[0];
		if (!big) return { error: "no layer", layers: layers.length };
		const { snapshotId } = await cdp.send("LayerTree.makeSnapshot", { layerId: big.layerId });
		const { commandLog } = await cdp.send("LayerTree.snapshotCommandLog", { snapshotId });
		const by = {};
		let shaders = 0;
		for (const c of commandLog) { by[c.method] = (by[c.method] ?? 0) + 1; if (c.params?.paint?.shader || c.params?.flags?.shader) shaders++; }
		return { layers: layers.length, drawing: layers.filter((l) => l.drawsContent).length, layer: `${big.width}x${big.height}`, ops: commandLog.length, by, shaders };
	} catch (e) { return { error: String(e).slice(0, 200) }; } finally { await cdp.detach().catch(() => {}); }
}
const pick = (s) => ({ styleCpu: s.style.cpuMs, styleEl: s.styleElements, layoutCpu: s.layout.cpuMs, paintCpu: s.paint.cpuMs, rasterN: s.raster.count, rasterCpu: s.raster.cpuMs, decodeCpu: s.decode.cpuMs });
for (let rep = 0; rep < reps; rep++) {
	for (const id of [...ids].sort(() => Math.random() - 0.5)) {
		const m = await loadMethod(id);
		const variants = {
			ph: [m, {}],
			"ph+jpg": [m, { src: (i) => jpgs[i % jpgs.length] }],
			jpg: [none, { src: (i) => jpgs[i % jpgs.length] }],
			"ph-rm": [m, { src: (i) => jpgs[i % jpgs.length] }],
			"ph+png": [m, { src: () => `file://${pngPath}` }],
		};
		for (const [variant, [mm, opts]] of Object.entries(variants)) {
			if (variant === "jpg" && id !== "flat") continue; // one reference is enough per rep
			const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 });
			await page.goto(writePage(pageHtml(mm, N, { cols: 5, ...opts }), `top-${id}-${variant.replace(/\W/g, "")}`));
			await waitContent(page);
			await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
			await idle(page, 800);
			const rec = { id, rep, variant };
			if (variant === "ph-rm") {
				const { events } = await traced(browser, page, async () => {
					await page.evaluate(() => {
						for (const el of document.querySelectorAll(".w")) for (const a of [...el.attributes]) if (a.name !== "class" && a.name !== "src" && a.name !== "width" && a.name !== "height") el.removeAttribute(a.name);
					});
					await idle(page, WAIT);
				});
				rec.remove = pick(summarize(events));
			}
			rec.ops = { error: 'skipped' }; // LayerTree.layerTreeDidChange never fired in headless shell; display-list op count not measured
			const { events } = await traced(browser, page, async () => {
				for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 1000); await idle(page, WAIT); }
			});
			rec.scroll = pick(summarize(events));
			appendFileSync(out, `${JSON.stringify(rec)}\n`);
			console.log(id.padEnd(32), variant.padEnd(7), `ops ${String(rec.ops.ops ?? rec.ops.error).padStart(6)} shaders ${String(rec.ops.shaders ?? "").padStart(5)} | scroll: paint ${rec.scroll.paintCpu.toFixed(1).padStart(6)} raster ${rec.scroll.rasterCpu.toFixed(0).padStart(5)}ms/${rec.scroll.rasterN} decode ${rec.scroll.decodeCpu.toFixed(0)}` + (rec.remove ? ` | remove: style ${rec.remove.styleCpu.toFixed(2)}ms/${rec.remove.styleEl}el paint ${rec.remove.paintCpu.toFixed(1)} raster ${rec.remove.rasterCpu.toFixed(0)}` : ""), JSON.stringify(rec.ops.by ?? {}).slice(0, 160));
			await page.context().close();
		}
	}
}
await browser.close();
