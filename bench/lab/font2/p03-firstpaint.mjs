// Probe 03: first paint. Does a data: URL @font-face render in the very first frame, or is there a blank / fallback
// flash? 200 placeholders (L2 layout), served over http from a local server, CPU throttled; every screencast frame is
// classified per placeholder as final / blank / other, and in-page instrumentation (test only) logs font status at
// each animation frame. Variants: inline <style> vs external stylesheet, ttf vs woff2, font-display values, and an
// http font with 300 ms latency as a positive control for "flash".
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { methodFor } from "./methods.mjs";
import { listCorpus } from "../wildcards/sandbox.mjs";
import { b64, chromium, sharp } from "./lib.mjs";

const SPEC = { shape: "3x2", sigma: 0.85, mode: "mix", cw: 3, init: "ls", N: 24 };
const m = await methodFor(SPEC);
const woff2 = m.woff2, ttf = m.ttf;
const corpus = await listCorpus();
const items = [];
for (const c of corpus.slice(0, 40)) {
	const meta = await sharp(c.path).metadata();
	const [[name, text]] = Object.entries((await m.encode(c.path)).attrs);
	items.push({ text, name, aspect: meta.width / meta.height });
}
const COUNT = 200, COLS = 10, CW = 120, CH = 84;
// the shipped decoder CSS with only the @font-face rule swapped
const cssFor = (src, display) => `html,body{margin:0;background:#fff}\n${m.css.replace(/@font-face\{[^}]*\}/, `@font-face{font-family:q;src:${src}${display ? `;font-display:${display}` : ""}}`)}`;
const boxes = [];
let body = "";
for (let i = 0; i < COUNT; i++) {
	const it = items[i % items.length];
	const w = it.aspect >= 1 ? 112 : Math.round(76 * it.aspect), h = Math.round(w / it.aspect);
	const left = (i % COLS) * CW + 4, top = Math.floor(i / COLS) * CH + 44;
	boxes.push({ left, top, w, h });
	body += `<div ${it.name}="${it.text}" style="position:absolute;left:${left}px;top:${top}px;width:${w}px;height:${h}px"></div>\n`;
}
const INSTR = `<script>window.__log=[];const t0=performance.now();let n=0;function f(){window.__log.push({frame:n,t:Math.round(performance.now()-t0),status:document.fonts.status,check:document.fonts.check("32px q"),faces:[...document.fonts].map(x=>x.status).join()});if(++n<8)requestAnimationFrame(f)}requestAnimationFrame(f);new PerformanceObserver(l=>{for(const e of l.getEntries())window.__log.push({paint:e.name,t:Math.round(e.startTime)})}).observe({type:"paint",buffered:true});</script>`;
const variants = {
	"inline style, ttf data:": { css: cssFor(`url(data:font/ttf;base64,${b64(ttf)})`), external: false },
	"inline style, woff2 data:": { css: cssFor(`url(data:font/woff2;base64,${b64(woff2)})`), external: false },
	"external css, woff2 data:": { css: cssFor(`url(data:font/woff2;base64,${b64(woff2)})`), external: true },
	"external css 200ms late, woff2 data:": { css: cssFor(`url(data:font/woff2;base64,${b64(woff2)})`), external: true, cssDelay: 200 },
	"inline, woff2 data:, font-display:swap": { css: cssFor(`url(data:font/woff2;base64,${b64(woff2)})`, "swap"), external: false },
	"inline, woff2 data:, font-display:optional": { css: cssFor(`url(data:font/woff2;base64,${b64(woff2)})`, "optional"), external: false },
	"CONTROL http font 300ms (default display)": { css: cssFor(`url(/font.woff2)`), external: false, fontDelay: 300 },
	"CONTROL http font 300ms, font-display:swap": { css: cssFor(`url(/font.woff2)`, "swap"), external: false, fontDelay: 300 },
};
let current;
const server = createServer((req, res) => {
	const v = current;
	if (req.url.startsWith("/page")) { res.setHeader("content-type", "text/html"); res.end(`<!doctype html><html><head><meta charset="utf-8">${INSTR}${v.external ? `<link rel="stylesheet" href="/d.css">` : `<style>${v.css}</style>`}</head><body><div style="position:absolute;left:0;top:0;width:100%;height:40px;background:#0a0"></div>${body}</body></html>`); }
	else if (req.url.startsWith("/d.css")) setTimeout(() => { res.setHeader("content-type", "text/css"); res.end(v.css); }, v.cssDelay ?? 0);
	else if (req.url.startsWith("/font.woff2")) setTimeout(() => { res.setHeader("content-type", "font/woff2"); res.end(woff2); }, v.fontDelay ?? 0);
	else { res.statusCode = 404; res.end(); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const browser = await chromium.launch();
const throttle = Number(process.argv[2] ?? 6);
async function classify(png, finalRaw) {
	const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	let fin = 0, blank = 0, other = 0;
	for (const b of boxes) {
		let d = 0, white = 0, n = 0;
		for (let y = b.top + 2; y < b.top + b.h - 2; y += 3) for (let x = b.left + 2; x < b.left + b.w - 2; x += 3) {
			const p = (y * info.width + x) * 3;
			if (p + 2 >= data.length) continue;
			d += Math.abs(data[p] - finalRaw[p]) + Math.abs(data[p + 1] - finalRaw[p + 1]) + Math.abs(data[p + 2] - finalRaw[p + 2]);
			if (data[p] > 250 && data[p + 1] > 250 && data[p + 2] > 250) white++;
			n++;
		}
		if (d / n / 3 < 2) fin++; else if (white / n > 0.98) blank++; else other++;
	}
	const bar = data[(20 * info.width + 600) * 3 + 1] > 150 && data[(20 * info.width + 600) * 3] < 30;
	return { fin, blank, other, bar };
}
let reference;
const RUNS = Number(process.argv[3] ?? 3);
for (const [label, v] of Object.entries(variants)) {
	current = v;
	const summary = [];
	for (let run = 0; run < RUNS; run++) {
		const context = await browser.newContext({ viewport: { width: COLS * CW, height: Math.ceil(COUNT / COLS) * CH + 40 }, deviceScaleFactor: 1 });
		const page = await context.newPage();
		const cdp = await context.newCDPSession(page);
		await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
		const frames = [];
		cdp.on("Page.screencastFrame", (f) => { frames.push({ data: Buffer.from(f.data, "base64"), ts: f.metadata.timestamp }); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
		await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
		await page.goto(`http://127.0.0.1:${port}/page?${Math.random()}`, { waitUntil: "load" });
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(1200);
		await cdp.send("Page.stopScreencast");
		const final = await page.screenshot({ type: "png" });
		reference ??= await sharp(final).removeAlpha().raw().toBuffer();
		const end = await classify(final, reference);
		const log = await page.evaluate(() => window.__log);
		// only frames that show the page's own content (green bar) count; earlier ones are the blank pre-commit surface
		const content = [];
		for (const f of frames) { const c = await classify(f.data, reference); if (c.bar) content.push({ ...c, ts: f.ts }); }
		const firstFinal = content.find((c) => c.fin === COUNT);
		const seq = content.slice(0, 4).map((c) => (c.fin === COUNT ? "FINAL" : c.blank === COUNT ? "blank" : c.other === COUNT ? "FALLBACK-TEXT" : `mixed(${c.fin}/${c.blank}/${c.other})`)).join(">");
		const raf = log.filter((l) => l.frame != null).slice(0, 2).map((l) => `${l.faces}`).join("/");
		summary.push(`${seq} [gap ${firstFinal && content[0] ? Math.round((firstFinal.ts - content[0].ts) * 1000) : "-"}ms; faces at raf0/raf1: ${raf}; end state ${end.fin === COUNT ? "ok" : `WRONG(${end.fin}/${end.blank}/${end.other})`}]`);
		await context.close();
	}
	console.log(`# ${label} (CPU ${throttle}x)\n   ${summary.join("\n   ")}`);
}
await browser.close();
server.close();
