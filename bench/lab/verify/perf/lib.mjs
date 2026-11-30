// Shared helpers for the independent perf check (bench/lab/verify/perf). Own measurement code:
// Chrome tracing via Playwright's browser.startTracing, event sums per phase, CDP for throttling.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
export const { chromium } = require("playwright");
export const HERE = dirname(fileURLToPath(import.meta.url));
export const BENCH = join(HERE, "..", "..", "..");
export const TMP = join(HERE, "tmp");
mkdirSync(TMP, { recursive: true });
export const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
// Landscape 3:2-ish corpus images only, so every payload is shown at (about) its own aspect in a 300x200 box.
const LANDSCAPE = /^(kodim(0[1235678]|1[1-6]|2[0-4])|p-land-\d+)$/;

export const METHODS = [
	"baseline", "lab-enc20-prop", "lab-enc20-fn", "lab-tclow-sep-d6", "lab-tclow-dct-d8", "lab-tclow-dct-d10",
	"lab-tclow-dct-d16", "lab-critic-prog-p16-l15-f19", "lab-tchigh-s103-n10x7", "lab-tchigh-s149-n12x8",
	"lab-tchigh-s149-n12x8-blobs", "lab-tchigh-f265-n12x8", "lab-tchigh-pcm170-n10x7-q4",
	"lab-priorart-lumagrid-4x3-attr", "lab-priorart-lumagrid-8x6-180b", "lab-font2-n24", "lab-font2-n96",
	"lab-priorart-ref-datauri-webp-16",
];

const cache = new Map();
/**
 * Loads a method's stylesheet and a list of real payloads. The payload list starts with the landscape corpus
 * images, then the rest of the corpus, then the holdout set (98 real payloads at most).
 * IMPORTANT: Blink shares ElementData between elements with identical attributes and then hits its matched-
 * properties cache, so repeating a payload makes style recalc almost free for style="..." carriers. A real page
 * has a different payload per image, so cells() below makes every payload unique (see uniquePayloads).
 */
export async function loadMethod(id) {
	if (cache.has(id)) return cache.get(id);
	let m;
	if (id === "flat") m = { id, css: "", element: "img", payloads: null };
	else if (id === "none") m = { id, css: "", element: "img", payloads: [""] };
	else {
		const mod = await import(join(BENCH, "methods", `${id}.mjs`));
		const read = (f) => { try { return JSON.parse(readFileSync(join(BENCH, "out", id, f), "utf8")).perImage; } catch { return []; } };
		const corpus = read("results.json");
		const all = [...corpus.filter((r) => LANDSCAPE.test(r.name)), ...corpus.filter((r) => !LANDSCAPE.test(r.name)), ...read("results.holdout.json")].map((r) => r.payload);
		if (all.length < 10) throw new Error(`${id}: only ${all.length} payloads`);
		m = { id, css: mod.css ?? "", element: mod.element ?? "img", payloads: all };
	}
	cache.set(id, m);
	return m;
}

/** k-th variant of a real payload: every integer of 3+ digits is moved by k (stays a valid mixed-radix value); font2 strings are rotated. */
function perturb(method, payload, k) {
	if (k === 0) return payload;
	if (method.element === "div") {
		return payload.replace(/="([^"]*)"/, (_, v) => { const r = k % v.length; return `="${v.slice(r)}${v.slice(0, r)}"`; });
	}
	if (payload.includes("url(")) return payload; // data-URI reference: cannot be perturbed
	return payload.replace(/-?\d{3,}/g, (t) => {
		const v = BigInt(t);
		const lo = t.startsWith("-") || method.id === "baseline" || method.id.startsWith("lab-enc20") ? -524288n : 0n;
		return String(v - BigInt(k) >= lo ? v - BigInt(k) : v + BigInt(k));
	});
}

/** n payloads, all different when `unique` (default); otherwise the first `distinct` real ones repeated. */
export function payloadList(method, n, { unique = true, distinct = 22 } = {}) {
	if (method.id === "flat") {
		return Array.from({ length: n }, (_, i) => `style="background:#${((unique ? i * 2654435761 : (i % distinct) * 2654435761) >>> 8 & 0xffffff).toString(16).padStart(6, "0").replace(/^f/, "e")}"`);
	}
	if (method.id === "none") return Array.from({ length: n }, () => "");
	if (!unique) return Array.from({ length: n }, (_, i) => method.payloads[i % Math.min(distinct, method.payloads.length)]);
	const out = [];
	const seen = new Set();
	for (let k = 0; out.length < n && k < 400; k++) {
		for (const p of method.payloads) {
			const q = perturb(method, p, k);
			if (seen.has(q)) continue;
			seen.add(q);
			out.push(q);
			if (out.length === n) break;
		}
		if (k === 0 && method.payloads[0].includes("url(")) break;
	}
	for (let i = 0; out.length < n; i++) out.push(out[i]); // only the data-URI reference repeats
	return out;
}

/** Markup of n placeholders. opts.src: function(i) -> image URL (default blank GIF); opts.attrs: extra attributes. */
export function cells(method, n, opts = {}) {
	const out = [];
	const list = payloadList(method, n, opts);
	for (let i = 0; i < n; i++) {
		const p = list[i];
		const src = opts.src ? opts.src(i) : GIF;
		const extra = opts.attrs ?? "";
		if (method.element === "div") {
			out.push(opts.src ? `<div class=w ${p}><img class=in ${extra} src="${src}"></div>` : `<div class=w ${p}></div>`);
		} else out.push(`<img class=w ${p} ${extra} src="${src}" width=3 height=2>`);
	}
	return out.join("");
}

/** Base page style: a grid of 300x200 CSS px boxes. `cols` fixed columns (default 10). */
export function baseCss({ cols = 10, fluid = false } = {}) {
	const grid = fluid
		? `display:grid;grid-template-columns:repeat(${cols},1fr)`
		: cols === "auto"
			? "display:grid;grid-template-columns:repeat(auto-fill,300px);grid-auto-rows:200px"
			: `display:grid;grid-template-columns:repeat(${cols},300px);grid-auto-rows:200px`;
	const box = fluid ? "width:100%;height:auto;aspect-ratio:3/2" : "width:300px;height:200px";
	return `html,body{margin:0;background:#fff}.g{${grid}}.w{${box};box-sizing:border-box}.w>img.in{position:absolute;inset:0;width:100%;height:100%;display:block}`;
}

export function pageHtml(method, n, opts = {}) {
	const body = (opts.body ?? `<div class=g>${cells(method, n, opts)}</div>`) + SENTINEL;
	return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(opts)}${opts.extraCss ?? ""}</style><style>${method.css}</style></head><body>${body}</body></html>`;
}

let fileSeq = 0;
export function writePage(html, tag = "p") {
	const path = join(TMP, `${tag}-${process.pid}-${fileSeq++}.html`);
	writeFileSync(path, html);
	return `file://${path}`;
}

export const CATEGORIES = [
	"devtools.timeline", "disabled-by-default-devtools.timeline", "cc", "viz", "blink.user_timing", "loading", "benchmark",
	"disabled-by-default-devtools.timeline.frame",
];

export async function traced(browser, page, fn, categories = CATEGORIES) {
	await browser.startTracing(page, { categories });
	let result;
	try {
		result = await fn();
	} finally {
		var buf = await browser.stopTracing();
	}
	const json = JSON.parse(buf.toString("utf8"));
	return { events: json.traceEvents ?? json, result };
}

import sharp from "sharp";
/**
 * Barrier: polls a 4x4 screenshot clip over a magenta sentinel element (last child of <body>) until it shows, i.e. until the compositor has activated and drawn the tree that contains the placeholders.
 * (A plain screenshot or a few rAFs do NOT wait for raster: they return the old, blank active tree.)
 */
export const SENTINEL = '<i id=sentinel style="position:absolute;left:0;top:0;width:4px;height:4px;background:#f0f"></i>';
/**
 * Barrier: polls a 4x4 screenshot clip over the magenta sentinel (last child of <body>) until it shows, i.e. until
 * the compositor has drawn a tree that contains the placeholders. NOTE: usually that tree is only activated once every
 * visible tile is rastered, but in a fraction of loads Chromium activates it at once and fills tiles in afterwards, so
 * callers that need complete raster must also wait / validate (see bench1.mjs). A plain screenshot or a few rAFs do
 * not wait for raster at all, and Page.captureScreenshot with clip.scale re-rasters every tile (do not use it).
 */
export async function waitContent(page, { x = 0, y = 0, timeout = 240000, interval = 25, rgb = [255, 0, 255] } = {}) {
	const start = Date.now();
	for (;;) {
		const png = await page.screenshot({ type: "png", clip: { x, y, width: 4, height: 4 } });
		const px = await sharp(png).raw().toBuffer();
		if (Math.abs(px[0] - rgb[0]) < 3 && Math.abs(px[1] - rgb[1]) < 3 && Math.abs(px[2] - rgb[2]) < 3) return Date.now() - start;
		if (Date.now() - start > timeout) throw new Error("content never appeared");
		await page.waitForTimeout(interval);
	}
}
export const settle = (page, frames = 3) =>
	page.evaluate(
		(frames) =>
			new Promise((resolve) => {
				let n = 0;
				const tick = () => (++n >= frames ? setTimeout(resolve, 0) : requestAnimationFrame(tick));
				requestAnimationFrame(tick);
			}),
		frames,
	);

/** Waits until no RasterTask / main-thread frame work is pending: polls a rAF + idle a few times. */
export async function idle(page, ms = 100) {
	// The 3rd rAF after a commit can only run once the pending tree of that commit has been activated
	// (commits wait for activation), so 4 rAFs + a pause + 2 rAFs means the content frame was drawn.
	await settle(page, 4);
	await page.waitForTimeout(ms);
	await settle(page, 2);
}

const PHASES = {
	parseHtml: ["ParseHTML"],
	parseCss: ["ParseAuthorStyleSheet"],
	style: ["UpdateLayoutTree"],
	layout: ["Layout"],
	prePaint: ["PrePaint"],
	paint: ["Paint"],
	layerize: ["Layerize"],
	commit: ["Commit"],
	raster: ["RasterTask"],
	decode: ["ImageDecodeTask", "Decode Image", "Decode LazyPixelRef"],
};

/**
 * Sums complete ("X") events per phase. dur = wall µs, tdur = thread CPU µs when the event has it.
 * Nested events with the same name (Layout inside Layout) are counted once (top-level only per thread).
 */
export function summarize(events) {
	const byName = new Map();
	for (const [phase, names] of Object.entries(PHASES)) for (const n of names) byName.set(n, phase);
	const out = {};
	for (const phase of Object.keys(PHASES)) out[phase] = { ms: 0, cpuMs: 0, count: 0 };
	out.styleElements = 0;
	const perThread = new Map();
	const threadName = new Map();
	for (const e of events) if (e.ph === "M" && e.name === "thread_name") threadName.set(`${e.pid}:${e.tid}`, e.args.name);
	for (const e of events) {
		if (e.ph !== "X") continue;
		const phase = byName.get(e.name);
		if (!phase) continue;
		const tn = threadName.get(`${e.pid}:${e.tid}`) ?? "";
		if (phase !== "raster" && phase !== "decode" && tn !== "CrRendererMain") continue;
		const key = `${e.pid}:${e.tid}:${phase}`;
		if (!perThread.has(key)) perThread.set(key, []);
		perThread.get(key).push(e);
	}
	for (const [key, list] of perThread) {
		const phase = key.split(":")[2];
		list.sort((a, b) => a.ts - b.ts || b.dur - a.dur);
		let end = -1;
		for (const e of list) {
			if (e.ts < end) continue; // nested inside the previous top-level event of the same phase
			end = e.ts + (e.dur ?? 0);
			out[phase].ms += (e.dur ?? 0) / 1000;
			out[phase].cpuMs += (e.tdur ?? e.dur ?? 0) / 1000;
			out[phase].count++;
			if (phase === "style") out.styleElements += e.args?.elementCount ?? 0;
		}
	}
	out.main = out.parseHtml.ms + out.parseCss.ms + out.style.ms + out.layout.ms + out.prePaint.ms + out.paint.ms + out.layerize.ms + out.commit.ms;
	return out;
}

export const median = (xs) => {
	const s = [...xs].sort((a, b) => a - b);
	return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};
export const quantile = (xs, q) => {
	const s = [...xs].sort((a, b) => a - b);
	const i = (s.length - 1) * q;
	const lo = Math.floor(i);
	const hi = Math.ceil(i);
	return s[lo] + (s[hi] - s[lo]) * (i - lo);
};
export const stats = (xs) => ({ med: median(xs), min: Math.min(...xs), max: Math.max(...xs), q1: quantile(xs, 0.25), q3: quantile(xs, 0.75), n: xs.length });

/**
 * Time of the first frame that contains the content, from navigationStart of the file:// document:
 * last significant Paint -> first ActivateLayerTree after it -> first DrawFrame (renderer compositor submits the frame)
 * -> end of the next viz Display::DrawAndSwap ("presented"; software compositing in headless).
 */
export function firstFrame(events, visibleTiles = 0) {
	const threadName = new Map();
	for (const e of events) if (e.ph === "M" && e.name === "thread_name") threadName.set(`${e.pid}:${e.tid}`, e.args.name);
	const tn = (e) => threadName.get(`${e.pid}:${e.tid}`) ?? "";
	const nav = events.find((e) => e.name === "navigationStart" && String(e.args?.data?.documentLoaderURL ?? "").startsWith("file:"));
	if (!nav) return { error: "no navigationStart" };
	const t0 = nav.ts;
	const paints = events.filter((e) => e.ph === "X" && e.name === "Paint" && tn(e) === "CrRendererMain" && e.ts >= t0);
	if (!paints.length) return { error: "no paint" };
	const maxDur = Math.max(...paints.map((e) => e.dur));
	const sig = paints.filter((e) => e.dur >= 0.2 * maxDur);
	const paint = sig[sig.length - 1];
	const after = (name, ts, thread) => events.filter((e) => e.name === name && e.ts >= ts && (!thread || tn(e) === thread)).sort((a, b) => a.ts - b.ts)[0];
	const commit = events.filter((e) => e.name === "Commit" && e.ph === "b" && tn(e) === "Compositor" && e.ts >= paint.ts + paint.dur).sort((a, b) => a.ts - b.ts)[0];
	const act = commit && after("ActivateLayerTree", commit.ts, "Compositor");
	const draw = act && after("DrawFrame", act.ts, "Compositor");
	const viz = draw && events.filter((e) => e.ph === "X" && e.name === "Display::DrawAndSwap" && e.ts >= draw.ts - 500).sort((a, b) => a.ts - b.ts)[0];
	const rasters = events.filter((e) => e.ph === "X" && e.name === "RasterTask" && e.ts >= t0 && (!act || e.ts < act.ts));
	// Robust "all visible tiles on screen": the K-th finished raster task (K = visible 256px tiles), then the next DrawFrame.
	const byEnd = events.filter((e) => e.ph === "X" && e.name === "RasterTask" && e.ts >= paint.ts).sort((a, b) => a.ts + a.dur - (b.ts + b.dur));
	const kth = visibleTiles && byEnd.length >= visibleTiles ? byEnd[visibleTiles - 1] : null;
	const drawK = kth && after("DrawFrame", kth.ts + kth.dur, "Compositor");
	const firstK = kth ? byEnd.slice(0, visibleTiles) : [];
	const lastTs = events.reduce((m, e) => (e.ts > m ? e.ts : m), 0);
	return {
		rasterTasks: byEnd.length,
		quietMs: byEnd.length ? (lastTs - (byEnd[byEnd.length - 1].ts + byEnd[byEnd.length - 1].dur)) / 1000 : NaN,
		completeMs: drawK ? (drawK.ts - t0) / 1000 : NaN,
		rasterVisible: { ms: firstK.reduce((s, e) => s + e.dur, 0) / 1000, cpuMs: firstK.reduce((s, e) => s + (e.tdur ?? e.dur), 0) / 1000 },
		sigPaints: sig.length,
		paintEndMs: (paint.ts + paint.dur - t0) / 1000,
		activateMs: act ? (act.ts - t0) / 1000 : NaN,
		drawMs: draw ? (draw.ts - t0) / 1000 : NaN,
		presentedMs: viz ? (viz.ts + viz.dur - t0) / 1000 : NaN,
		vizDrawMs: viz ? viz.dur / 1000 : NaN,
		rasterBeforeActivation: { count: rasters.length, ms: rasters.reduce((s, e) => s + e.dur, 0) / 1000, cpuMs: rasters.reduce((s, e) => s + (e.tdur ?? e.dur), 0) / 1000 },
	};
}
