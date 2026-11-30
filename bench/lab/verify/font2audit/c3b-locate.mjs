// where are the large interior differences at big sizes? Render one item at width W, compare with the DPR-3 reference resized by sharp.
import { chromium, items, esc, OUT, sharp } from "./lib.mjs";
const n24 = await items("lab-font2-n24", "corpus");
const t = n24.items.find((i) => i.name === "p-wide-2");
const b = await chromium.launch();
for (const [W, dpr] of [[384, 1], [1000, 1], [1600, 1], [800, 2], [384, 3]]) {
	const page = await b.newPage({ viewport: { width: 1700, height: 900 }, deviceScaleFactor: dpr });
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}${n24.css}</style><div class=t ${t.attr}="${esc(t.text)}" style="width:${W}px;aspect-ratio:${t.w}/${t.h};margin:20px"></div>`);
	await page.evaluate(() => document.fonts.ready);
	const box = await page.evaluate(() => { const r = document.querySelector(".t").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
	const shot = await page.screenshot({ clip: { x: box.x - 10, y: box.y - 10, width: box.w + 20, height: box.h + 20 } });
	const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	// scan: pixels inside the box (inset 3 device px) that differ from their 4-neighbour mean by > 40 => isolated artefacts
	const p0 = Math.round(10 * dpr), bw = Math.round(box.w * dpr), bh = Math.round(box.h * dpr);
	let hits = []; let white = 0;
	for (let y = p0 + 3; y < p0 + bh - 3; y++) for (let x = p0 + 3; x < p0 + bw - 3; x++) {
		const i = (y * info.width + x) * 3;
		let m = 0; for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) { const j = ((y + dy) * info.width + x + dx) * 3; m = Math.max(m, Math.abs(data[i] - data[j]) + Math.abs(data[i + 1] - data[j + 1]) + Math.abs(data[i + 2] - data[j + 2])); }
		if (m > 90) hits.push([x - p0, y - p0, data[i], data[i + 1], data[i + 2]]);
		if (data[i] > 250 && data[i + 1] > 250 && data[i + 2] > 250) white++;
	}
	const ys = [...new Set(hits.map((h) => h[1]))], xs = [...new Set(hits.map((h) => h[0]))];
	console.log(`W ${W} dpr ${dpr} box ${box.w}x${box.h.toFixed(2)}: sharp-edge pixels ${hits.length}, pure-white interior pixels ${white}, rows ${ys.slice(0, 6)} (${ys.length}), cols ${xs.slice(0, 6)} (${xs.length}) sample ${JSON.stringify(hits.slice(0, 3))}`);
	if (W === 1600) await sharp(shot).png().toFile(`${OUT}/c3/big-1600-p-wide-2.png`);
	await page.close();
}
await b.close();
