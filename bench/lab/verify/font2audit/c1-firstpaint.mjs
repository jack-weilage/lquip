// Check 1: first paint. 50 placeholders, real HTTP server, CDP screencast of every frame, CPU throttle 1x/4x/20x,
// stylesheet inline or external, cold or warm HTTP cache. font2-n24 against tclow-dct-d10 in the same run.
// usage: bun c1-firstpaint.mjs [reps] [extra chromium arg ...]
import { createServer } from "node:http";
import { writeFileSync, mkdirSync } from "node:fs";
import { chromium, items, esc, OUT, sharp } from "./lib.mjs";
const REPS = Number(process.argv[2] ?? 2);
const ARGS = process.argv.slice(3).filter((a) => a.startsWith("--"));
const MODE = process.argv.slice(3).find((a) => !a.startsWith("--")) ?? "std";
const TAG = ARGS.length ? ARGS.join("_").replace(/[^a-zA-Z0-9]+/g, "-") : MODE;
mkdirSync(`${OUT}/c1`, { recursive: true });
const F = await items("lab-font2-n24", "holdout", 50);
const G = await items("lab-tclow-dct-d10", "holdout", 50);
const COLS = 10, CW = 124, CH = 120, TOP = 60;
const boxes = F.items.map((it, i) => { const w = it.aspect >= 1 ? 112 : Math.round(84 * it.aspect), h = Math.round(w / it.aspect); return { x: (i % COLS) * CW + 6, y: Math.floor(i / COLS) * CH + TOP, w, h }; });
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const bodyF = F.items.map((it, i) => `<div ${it.attr}="${esc(it.text)}" style="position:absolute;left:${boxes[i].x}px;top:${boxes[i].y}px;width:${boxes[i].w}px;height:${boxes[i].h}px"></div>`).join("\n");
const bodyG = G.items.map((it, i) => `<img style="${esc(it.style)};position:absolute;left:${boxes[i].x}px;top:${boxes[i].y}px;width:${boxes[i].w}px;height:${boxes[i].h}px" src="${BLANK}">`).join("\n");
const BASE = "html,body{margin:0;background:#fff}h1{font:20px sans-serif;margin:0;padding:8px;background:#0a0;color:#fff;height:28px}";
// long task variant: block the main thread for 4 s right after the first frame (hydration-like), test instrumentation only
const BLOCK = `<script>requestAnimationFrame(()=>setTimeout(()=>{const t=performance.now();while(performance.now()-t<4000);},0))</script>`;
let cur;
const server = createServer((req, res) => {
	if (req.url.startsWith("/page")) {
		const css = cur.method === "font2" ? F.css : G.css;
		const body = cur.method === "font2" ? bodyF : bodyG;
		res.setHeader("content-type", "text/html; charset=utf-8"); res.setHeader("cache-control", "no-cache");
		res.end(`<!doctype html><html><head><meta charset="utf-8"><title>t</title><style>${BASE}</style>${cur.external ? `<link rel="stylesheet" href="/d-${cur.method}.css">` : `<style>${css}</style>`}</head><body><h1>Gallery</h1>${body}${cur.block ? BLOCK : ""}</body></html>`);
	} else if (req.url.startsWith("/d-")) {
		res.setHeader("content-type", "text/css"); res.setHeader("cache-control", "max-age=86400");
		setTimeout(() => res.end(req.url.includes("font2") ? F.css : G.css), cur.cssDelay ?? 0);
	} else { res.statusCode = 404; res.end(); }
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/page`;
const browser = await chromium.launch({ args: ARGS });
async function classify(png, finalRaw) {
	const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	let fin = 0, blank = 0, other = 0; let worst = 0;
	for (const b of boxes) {
		let dF = 0, dW = 0, n = 0;
		for (let y = b.y + 2; y < b.y + b.h - 2; y++) for (let x = b.x + 2; x < b.x + b.w - 2; x++) for (let c = 0; c < 3; c++) { const v = data[(y * info.width + x) * 3 + c]; dF += Math.abs(v - finalRaw[(y * info.width + x) * 3 + c]); dW += 255 - v; n++; }
		dF /= n; dW /= n;
		if (dF < 4) fin++; else if (dW < 2) blank++; else { other++; worst = Math.max(worst, dF); }
	}
	// header visible? (green bar)
	const p = (10 * info.width + 400) * 3; const header = data[p] < 60 && data[p + 1] > 120;
	return { fin, blank, other, header, worst };
}
async function run(cfg, label, save) {
	const ctx = await browser.newContext({ viewport: { width: COLS * CW, height: TOP + 5 * CH }, deviceScaleFactor: 1 });
	const out = [];
	for (const pass of ["cold", "warm"]) {
		cur = cfg;
		const page = await ctx.newPage();
		const cdp = await ctx.newCDPSession(page);
		await cdp.send("Emulation.setCPUThrottlingRate", { rate: cfg.throttle });
		const frames = [];
		cdp.on("Page.screencastFrame", (f) => { frames.push({ ts: f.metadata.timestamp * 1000, data: f.data }); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
		await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
		await page.goto(url, { waitUntil: "load" });
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(cfg.block ? 6500 : 700 + cfg.throttle * 120);
		await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
		const perf = await page.evaluate(() => ({ origin: performance.timeOrigin, paints: performance.getEntriesByType("paint").map((e) => [e.name, Math.round(e.startTime)]), fonts: [...document.fonts].map((f) => f.status).join() }));
		const finalPng = await page.screenshot();
		await cdp.send("Page.stopScreencast");
		const finalRaw = (await sharp(finalPng).removeAlpha().raw().toBuffer());
		const rows = [];
		for (const f of frames) { const c = await classify(Buffer.from(f.data, "base64"), finalRaw); rows.push({ t: Math.round(f.ts - perf.origin), ...c, data: f.data }); }
		// dedupe consecutive identical classifications
		const first = rows.find((r) => r.header);
		const allFinal = rows.find((r) => r.fin === boxes.length);
		const otherFrames = rows.filter((r) => r.other > 0);
		const missing = first && allFinal ? allFinal.t - first.t : null;
		const o = { label, pass, throttle: cfg.throttle, frames: rows.length, FP: perf.paints.find((p) => p[0] === "first-paint")?.[1], FCP: perf.paints.find((p) => p[0] === "first-contentful-paint")?.[1], tFirstContentFrame: first?.t, firstFrame: first ? `${first.fin} final / ${first.blank} blank / ${first.other} other` : "none", tAllFinal: allFinal?.t, missingMs: missing, framesBetween: first && allFinal ? rows.filter((r) => r.t >= first.t && r.t < allFinal.t).length : null, otherFrames: otherFrames.length, otherMaxBoxes: Math.max(0, ...otherFrames.map((r) => r.other)), seq: rows.filter((r) => r.header).map((r) => `${r.t}:${r.fin}/${r.blank}/${r.other}`).slice(0, 8).join(" ") };
		out.push(o);
		if (save && otherFrames.length) { const w = otherFrames.reduce((a, b) => (b.other > a.other ? b : a)); writeFileSync(`${OUT}/c1/${TAG}-${label.replace(/[^a-z0-9]+/gi, "-")}-${pass}-other.png`, Buffer.from(w.data, "base64")); }
		if (save && first && first.blank > 0) writeFileSync(`${OUT}/c1/${TAG}-${label.replace(/[^a-z0-9]+/gi, "-")}-${pass}-first.png`, Buffer.from(first.data, "base64"));
		await page.close();
	}
	await ctx.close();
	return out;
}
const cfgs = [];
if (MODE === "block") { for (const method of ["font2", "tclow"]) cfgs.push({ method, external: false, throttle: 1, block: true }); }
else for (const throttle of [1, 4, 20]) for (const external of [false, true]) for (const method of ["font2", "tclow"]) cfgs.push({ method, external, throttle });
const all = [];
for (let rep = 0; rep < REPS; rep++) for (const cfg of cfgs) {
	const label = `${cfg.method} ${cfg.external ? "external" : "inline"} ${cfg.throttle}x${cfg.block ? " +4s long task" : ""}`;
	for (const o of await run(cfg, label, rep === 0)) { all.push({ rep, ...o }); console.log(`${o.label.padEnd(24)} ${o.pass} rep${rep} | FP ${o.FP} FCP ${o.FCP} | first content frame @${o.tFirstContentFrame}: ${o.firstFrame} | all final @${o.tAllFinal} | missing ${o.missingMs} ms (${o.framesBetween} frames) | frames with non-blank non-final boxes: ${o.otherFrames} (max ${o.otherMaxBoxes} boxes) | ${o.seq}`); }
}
// summary
console.log("\nSUMMARY (missing = ms between the first frame that shows the page header and the first frame where all 50 placeholders are final)");
const keys = [...new Set(all.map((o) => `${o.label} | ${o.pass}`))];
for (const k of keys) { const r = all.filter((o) => `${o.label} | ${o.pass}` === k); console.log(`${k.padEnd(36)} missing ms: ${r.map((o) => o.missingMs).join(", ")} | placeholders final in first frame: ${r.map((o) => o.firstFrame.split(" ")[0]).join(", ")} | other-frames: ${r.map((o) => o.otherFrames).join(", ")}`); }
writeFileSync(`${OUT}/c1/${TAG}.json`, JSON.stringify(all, null, 1));
await browser.close(); server.close();
