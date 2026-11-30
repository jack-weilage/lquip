// Part 6: pixel identity and recalc of the dct-d10 rewrites. bun opt/measure.mjs identity | time <reps> [variants...]
import sharp from "sharp";
import { chromium, loadMethod, payloadList, GIF, baseCss, SENTINEL, writePage, traced, summarize, waitContent, idle, median } from "../lib.mjs";
import { variants } from "./variants.mjs";
const mode = process.argv[2] ?? "identity";
const m = await loadMethod("lab-tclow-dct-d10");
const browser = await chromium.launch();
if (mode === "identity") {
	// 300 unique payloads (98 real + perturbed), three box shapes, device scale factors 1 and 2.
	const list = payloadList(m, 300);
	const shots = {};
	for (const dpr of [1, 2]) {
		for (const [name, css] of Object.entries(variants)) {
			const page = await browser.newPage({ viewport: { width: 1920, height: 2400 }, deviceScaleFactor: dpr });
			const cells = list.map((p, i) => `<img ${p} src="${GIF}" style="width:${[192, 120, 240][i % 3]}px;height:${[128, 180, 96][i % 3]}px;vertical-align:top">`).join("");
			await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff;line-height:0}</style><style>${css}</style>${cells}`);
			const png = await page.screenshot({ type: "png", fullPage: true });
			shots[name] = await sharp(png).raw().toBuffer({ resolveWithObject: true });
			await page.close();
		}
		const a = shots.orig.data;
		let nonWhite = 0;
		for (let i = 0; i < a.length; i += shots.orig.info.channels) if (a[i] < 250 || a[i + 1] < 250 || a[i + 2] < 250) nonWhite++;
		for (const [name, s] of Object.entries(shots)) {
			let diff = 0;
			let max = 0;
			if (s.data.length !== a.length) { console.log(name, "SIZE DIFFERS"); continue; }
			for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - s.data[i]); if (d) { diff++; if (d > max) max = d; } }
			console.log(`dpr ${dpr} ${name.padEnd(5)} ${shots.orig.info.width}x${shots.orig.info.height} painted px ${nonWhite}  differing channel values ${diff}  max |diff| ${max}  css ${variants[name].length} B`);
		}
	}
} else {
	const reps = +(process.argv[3] ?? 7);
	const names = process.argv.length > 4 ? process.argv.slice(4) : Object.keys(variants);
	const N = 400;
	const list = payloadList(m, N);
	const cells = list.map((p) => `<img class=w ${p} src="${GIF}" width=3 height=2>`).join("");
	const flatCells = payloadList(await loadMethod("flat"), N).map((p) => `<img class=w ${p} src="${GIF}" width=3 height=2>`).join("");
	const urls = { flat: writePage(`<!doctype html><style>${baseCss({ cols: 5 })}</style><div class=g>${flatCells}</div>${SENTINEL}`, "opt-flat") };
	for (const k of names) urls[k] = writePage(`<!doctype html><style>${baseCss({ cols: 5 })}</style><style>${variants[k]}</style><div class=g>${cells}</div>${SENTINEL}`, `opt-${k}`);
	const res = {};
	for (let rep = 0; rep < reps; rep++) {
		for (const k of Object.keys(urls).sort(() => Math.random() - 0.5)) {
			const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 });
			const { events } = await traced(browser, page, async () => { await page.goto(urls[k]); await waitContent(page); await idle(page, 100); }, ["devtools.timeline"]);
			const s = summarize(events);
			(res[k] ??= []).push({ style: (s.style.cpuMs * 1000) / N, paint: (s.paint.cpuMs * 1000) / 30, wallStyle: (s.style.ms * 1000) / N });
			await page.context().close();
		}
	}
	const base = median(res.orig?.map((r) => r.style) ?? [NaN]);
	for (const [k, rs] of Object.entries(res)) {
		const st = rs.map((r) => r.style).sort((a, b) => a - b);
		console.log(`${k.padEnd(6)} style µs/el median ${median(st).toFixed(0).padStart(5)} [${st[0].toFixed(0)}..${st[st.length - 1].toFixed(0)}]  x${(base / median(st)).toFixed(2)} faster than orig   (wall median ${median(rs.map((r) => r.wallStyle)).toFixed(0)})  css ${k === "flat" ? 0 : variants[k].length} B`);
	}
}
await browser.close();
