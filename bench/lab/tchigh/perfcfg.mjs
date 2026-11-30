// Style-recalc cost of generator configs without going through the harness:
//   bun bench/lab/tchigh/perfcfg.mjs <config> [key=value ...] [-- <config> [key=value ...]] ...   [--paint]
// Encodes the corpus with the linear-model encoder only (fast, payload values are realistic), builds a page of 200
// placeholders and reports recalc µs/element (CDP RecalcStyleDuration, best of 5); with --paint also first frame / repaint.
import { brotliCompressSync } from "node:zlib";
import { loadCorpus } from "../codec/lib.mjs";
import { configs } from "./configs.mjs";
import { parseOver } from "./eval.mjs";
import { build } from "./gen.mjs";
import { GIF, close, open, recalc } from "./probes/recalc.mjs";
const argv = process.argv.slice(2);
const paintToo = argv.includes("--paint");
const groups = [[]];
for (const a of argv) { if (a === "--paint") continue; if (a === "--") groups.push([]); else groups[groups.length - 1].push(a); }
const images = await loadCorpus();
const N = 200;
const browser = await open();
const base = "body{margin:0}img.w{display:inline-block;width:240px;height:160px;vertical-align:top}";
async function paint(css, cells) {
	const times = [];
	for (let rep = 0; rep < 6; rep++) {
		const page = await browser.newPage({ viewport: { width: 2400, height: 3300 }, deviceScaleFactor: 1 });
		const t0 = performance.now();
		await page.setContent(`<!doctype html><style>${base}${css}</style>${cells}`);
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		await page.screenshot({ type: "jpeg", quality: 30 });
		const t1 = performance.now();
		await page.evaluate(() => { document.body.style.paddingTop = "1px"; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
		await page.screenshot({ type: "jpeg", quality: 30 });
		const t2 = performance.now();
		if (rep) times.push([t1 - t0, t2 - t1]);
		await page.close();
	}
	const med = (k) => times.map((t) => t[k]).sort((a, b) => a - b)[2];
	return [med(0), med(1)];
}
const flatCells = Array.from({ length: N }, () => `<img class=w style="background:#789" src="${GIF}">`);
const flat = paintToo ? await paint("", flatCells.join("")) : [0, 0];
for (const g of groups) {
	const name = g.find((a) => configs[a]);
	const over = parseOver(g);
	const codec = await build({ ...configs[name], ...over });
	const payloads = images.map((img) => codec.wrap(codec.encodeLab(img.lab32, img.w32, img.h32, { refine: false }).idx));
	const cells = Array.from({ length: N }, (_, i) => `<img class=w ${Object.entries(payloads[i % payloads.length].attrs).map(([k, v]) => `${k}="${v}"`).join(" ")} src="${GIF}">`);
	const r = await recalc(codec.css, cells, { reps: 8 });
	let text = `${`${name} ${JSON.stringify(over)}`.padEnd(60)} recalc ${r.toFixed(0).padStart(5)} µs/el | ${codec.comps.length} comps, css ${codec.css.length}/${brotliCompressSync(Buffer.from(codec.css)).length}`;
	if (paintToo) { const t = await paint(codec.css, cells.join("")); text += ` | first frame ${((t[0] - flat[0]) / N).toFixed(2)} ms/el, repaint ${((t[1] - flat[1]) / N).toFixed(2)} ms/el`; }
	console.log(text);
}
await close();
