// Checks 3 (background dependence), 4 (size/density) and 5 (harness independence).
// Usage: bun check345.mjs [methodFilter]
import { METHODS, SHORT, method, attrs, launch, sharp, BLANK_GIF, OUT } from "./lib.mjs";
import { join } from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";
const filter = process.argv[2];
const DIM = { kodim23: [512, 341], kodim19: [341, 512], "p-wide-1": [512, 213], "p-square-1": [512, 512] };
const box = (name, long = 384) => { const [w, h] = DIM[name]; const s = long / Math.max(w, h); return [Math.round(w * s), Math.round(h * s)]; };
const dir = join(OUT, "c345"); mkdirSync(dir, { recursive: true });

// ---- page builders -------------------------------------------------------------------------
function harnessImg(m, name, key, x, y, w, h, extra = "") {
	const [iw, ih] = DIM[name];
	return `<img data-k="${key}" ${attrs(m.payloads[name], `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;display:block;${extra}`)} src="${BLANK_GIF}" width="${iw}" height="${ih}">`;
}
const doc = (m, body, bg = "#fff", extraCss = "") => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:${bg}}${extraCss}</style><style>${m.css}</style></head><body>${body}</body></html>`;
function refCells(m, names = Object.keys(DIM)) {
	return names.map((n, i) => { const [w, h] = box(n); return harnessImg(m, n, `ref-${n}`, 8 + i * 400, 8, w, h); }).join("\n");
}
function mainPage(m) {
	const out = [refCells(m)];
	let y = 420;
	// widths, landscape (kodim23) in column A and portrait (kodim19) in column B
	let ya = y, yb = y;
	for (const w of [96, 200, 384, 800, 1400]) {
		const ha = Math.round(w * 341 / 512), hb = Math.round(w * 512 / 341);
		out.push(harnessImg(m, "kodim23", `w${w}-kodim23`, 8, ya, w, ha)); ya += ha + 8;
		out.push(harnessImg(m, "kodim19", `w${w}-kodim19`, 1424, yb, w, hb)); yb += hb + 8;
	}
	// aspect ratios with the kodim23 payload (stretch test), column C
	let x = 2840, yc = y;
	for (const [k, w, h] of [["1x3", 128, 384], ["9x16", 216, 384], ["1x1", 384, 384], ["16x9", 384, 216], ["3x1", 384, 128]]) { out.push(harnessImg(m, "kodim23", `ar${k}`, x, yc, w, h)); yc += h + 8; }
	// fractional position and size
	out.push(harnessImg(m, "kodim23", "frac", 2840.3, yc + 0.7, 384, 256)); yc += 270;
	out.push(harnessImg(m, "kodim23", "fracsize", 2840, yc, 383.5, 255.6)); yc += 270;
	// css zoom wrappers
	for (const z of [1.1, 0.9]) { out.push(`<div style="position:absolute;left:${2840}px;top:${yc}px"><div style="zoom:${z};position:relative">${harnessImg(m, "kodim23", `csszoom${z}`, 0, 0, 384, 256)}</div></div>`); yc += 300; }
	// ---- check 5: normal flow. width/height attributes 768x512 (3:2) so the used box is exactly 384x256.
	const P = m.payloads.kodim23;
	const flow = (key, inner) => { const s = `<div style="position:absolute;left:${x}px;top:${yc}px;width:420px">${inner}</div>`; yc += 280; return s; };
	out.push(flow("n-inline", `<div style="width:384px">t<img data-k="n-inline" ${attrs(P, "max-width:100%;height:auto")} src="http://hang.test/f.jpg" width="768" height="512">t</div>`.replaceAll(">t<", "><")));
	out.push(flow("n-block", `<div style="width:384px"><img data-k="n-block" ${attrs(P, "display:block;max-width:100%;height:auto")} src="http://hang.test/f.jpg" width="768" height="512"></div>`));
	out.push(flow("n-flex", `<div style="display:flex;width:384px"><img data-k="n-flex" ${attrs(P, "flex:1;min-width:0;max-width:100%;height:auto")} src="http://hang.test/f.jpg" width="768" height="512"></div>`));
	out.push(flow("n-grid", `<div style="display:grid;grid-template-columns:384px 1fr"><img data-k="n-grid" ${attrs(P, "width:100%;height:auto")} src="http://hang.test/f.jpg" width="768" height="512"></div>`));
	out.push(flow("n-pct", `<div style="width:768px"><img data-k="n-pct" ${attrs(P, "width:50%;height:auto")} src="http://hang.test/f.jpg" width="768" height="512"></div>`));
	out.push(flow("n-noattr", `<img data-k="n-noattr" ${attrs(P, "width:384px;height:256px")} src="${BLANK_GIF}">`));
	out.push(flow("n-pending", `<img data-k="n-pending" ${attrs(P, "display:block;width:384px;height:auto")} src="http://hang.test/x.jpg" width="768" height="512">`));
	out.push(flow("n-lazy-nosrc", `<img data-k="n-lazy-nosrc" ${attrs(P, "display:block;width:384px;height:auto")} loading="lazy" width="768" height="512">`));
	out.push(flow("n-picture", `<picture><source srcset="http://hang.test/y.webp" type="image/webp"><img data-k="n-picture" ${attrs(P, "display:block;width:384px;height:auto")} src="http://hang.test/y.jpg" width="768" height="512"></picture>`));
	// cover hook: 256x256 object-fit:cover box with --box:1; expected = centre 256 crop of the 384x256 reference
	out.push(flow("n-cover", `<img data-k="n-cover" ${attrs(P, "display:block;width:256px;height:256px;object-fit:cover;--box:1")} src="${BLANK_GIF}" width="768" height="512">`));
	out.push(flow("n-cover-nobox", `<img data-k="n-cover-nobox" ${attrs(P, "display:block;width:256px;height:256px;object-fit:cover")} src="${BLANK_GIF}" width="768" height="512">`));
	return doc(m, out.join("\n") + `<div style="position:absolute;left:0;top:${Math.max(ya, yb, yc)}px;width:1px;height:1px"></div>`);
}

// ---- rendering ----------------------------------------------------------------------------
async function shoot(browser, html, dpr, opts = {}) {
	const ctx = await browser.newContext({ viewport: { width: opts.vw ?? 1640, height: 900 }, deviceScaleFactor: dpr, ...(opts.ctx ?? {}) });
	const pg = await ctx.newPage();
	if (opts.media) await pg.emulateMedia(opts.media);
	await pg.route("http://hang.test/**", () => {});
	await pg.setContent(html, { waitUntil: "domcontentloaded" });
	await pg.waitForTimeout(250);
	const rects = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-k]")].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.k, { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }]; })));
	const png = await pg.screenshot({ type: "png", fullPage: true });
	await ctx.close();
	const crops = {};
	const meta = await sharp(png).metadata();
	for (const [k, r] of Object.entries(rects)) {
		// Pixel-snapped crop; at fractional device positions the outer 2 device px are dropped (partially covered edge pixels).
		const fracEdge = [r.x * dpr, r.y * dpr, (r.x + r.w) * dpr, (r.y + r.h) * dpr].some((v) => Math.abs(v - Math.round(v)) > 0.01) ? 2 : 0;
		const left = Math.round(r.x * dpr) + fracEdge, top = Math.round(r.y * dpr) + fracEdge;
		const width = Math.min(meta.width - left, Math.round((r.x + r.w) * dpr) - fracEdge - left), height = Math.min(meta.height - top, Math.round((r.y + r.h) * dpr) - fracEdge - top);
		const { data, info } = await sharp(png).extract({ left, top, width, height }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
		crops[k] = { data, w: info.width, h: info.height, rect: r };
	}
	return { crops, png };
}
const toPng = (c) => sharp(c.data, { raw: { width: c.w, height: c.h, channels: 3 } }).png();
async function resized(c, w, h) {
	if (c.w === w && c.h === h) return c.data;
	return sharp(c.data, { raw: { width: c.w, height: c.h, channels: 3 } }).resize(w, h, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer();
}
/** Compares two crops at a common size (the smaller of the two). Returns mean/max over all pixels and over the interior. */
async function cmp(a, b) {
	const w = Math.min(a.w, b.w), h = Math.min(a.h, b.h);
	const A = await resized(a, w, h), B = await resized(b, w, h);
	const mx = Math.max(2, Math.round(w * 0.04)), my = Math.max(2, Math.round(h * 0.04));
	let sum = 0, max = 0, isum = 0, imax = 0, n = 0, inn = 0;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const i = (y * w + x) * 3;
		const d = (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2])) / 3;
		const dm = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
		sum += d; n++; if (dm > max) max = dm;
		if (x >= mx && x < w - mx && y >= my && y < h - my) { isum += d; inn++; if (dm > imax) imax = dm; }
	}
	// noise-robust comparison at 64 px on the long side (gradient dither averages out), plus the outer ring there
	const k = 64 / Math.max(w, h), w6 = Math.max(4, Math.round(w * k)), h6 = Math.max(4, Math.round(h * k));
	const A6 = await resized(a, w6, h6), B6 = await resized(b, w6, h6);
	let s6 = 0, x6 = 0, e6 = 0, en = 0, es = 0;
	for (let y = 0; y < h6; y++) for (let x = 0; x < w6; x++) {
		const i = (y * w6 + x) * 3;
		const d = (Math.abs(A6[i] - B6[i]) + Math.abs(A6[i + 1] - B6[i + 1]) + Math.abs(A6[i + 2] - B6[i + 2])) / 3;
		s6 += d; x6 = Math.max(x6, Math.abs(A6[i] - B6[i]), Math.abs(A6[i + 1] - B6[i + 1]), Math.abs(A6[i + 2] - B6[i + 2]));
		if (x < 2 || y < 2 || x >= w6 - 2 || y >= h6 - 2) { e6 += d; en++; es += (A6[i] + A6[i + 1] + A6[i + 2] - B6[i] - B6[i + 1] - B6[i + 2]) / 3; }
	}
	return { mean: +(sum / n).toFixed(2), max, imean: +(isum / inn).toFixed(2), imax, at: `${w}x${h}`, m64: +(s6 / (w6 * h6)).toFixed(2), x64: x6, edge64: +(e6 / en).toFixed(2), edgeSigned64: +(es / en).toFixed(2) };
}
/** Seam detector at native resolution: largest row / column mean of |second difference| (line or step artefacts). */
function seams(c) {
	const { data, w, h } = c;
	const lum = new Float32Array(w * h);
	for (let i = 0; i < w * h; i++) lum[i] = (data[i * 3] + data[i * 3 + 1] + data[i * 3 + 2]) / 3;
	// Profiles of segment means (4 segments across), so that dither noise averages out and a 1 px line or a step stands out.
	const SEG = 4;
	let row = 0, rowAt = -1, col = 0, colAt = -1;
	for (let sgm = 0; sgm < SEG; sgm++) {
		const xa = Math.floor(w * sgm / SEG), xb = Math.floor(w * (sgm + 1) / SEG), p = new Float32Array(h);
		for (let y = 0; y < h; y++) { let t = 0; for (let x = xa; x < xb; x++) t += lum[y * w + x]; p[y] = t / (xb - xa); }
		for (let y = 1; y < h - 1; y++) { const v = Math.abs(p[y - 1] - 2 * p[y] + p[y + 1]); if (v > row) { row = v; rowAt = y; } }
		const ya = Math.floor(h * sgm / SEG), yb = Math.floor(h * (sgm + 1) / SEG), q = new Float32Array(w);
		for (let x = 0; x < w; x++) { let t = 0; for (let y = ya; y < yb; y++) t += lum[y * w + x]; q[x] = t / (yb - ya); }
		for (let x = 1; x < w - 1; x++) { const v = Math.abs(q[x - 1] - 2 * q[x] + q[x + 1]); if (v > col) { col = v; colAt = x; } }
	}
	return { row: +row.toFixed(2), rowAt, col: +col.toFixed(2), colAt, size: `${w}x${h}` };
}

const browser = await launch();
const results = {};
for (const id of METHODS) {
	if (filter && !id.includes(filter)) continue;
	const m = method(id), s = SHORT(id), R = {};
	const main = await shoot(browser, mainPage(m), 1, { vw: 3300 });
	writeFileSync(join(dir, `${s}.main.png`), main.png);
	const ref = main.crops["ref-kodim23"], refP = main.crops["ref-kodim19"];
	// check 3: backgrounds
	R.bg = {};
	const variants = { black: doc(m, refCells(m), "#000"), grey: doc(m, refCells(m), "#808080"), parentimg: doc(m, `<div style="position:absolute;inset:0;width:1640px;height:420px;background:repeating-conic-gradient(#f0f 0 25%,#0f0 0 50%) 0 0/32px 32px">${refCells(m)}</div>`) , darkscheme: doc(m, refCells(m), "Canvas", ":root{color-scheme:dark}") };
	for (const [k, html] of Object.entries(variants)) {
		const v = await shoot(browser, html, 1, k === "darkscheme" ? { ctx: { colorScheme: "dark" } } : {});
		if (k === "parentimg") writeFileSync(join(dir, `${s}.bg-parentimg.png`), v.png);
		let mean = 0, max = 0, m64 = 0, x64 = 0;
		for (const n of Object.keys(DIM)) { const d = await cmp(main.crops[`ref-${n}`], v.crops[`ref-${n}`]); mean += d.mean / 4; max = Math.max(max, d.max); m64 += d.m64 / 4; x64 = Math.max(x64, d.x64); }
		R.bg[k] = { mean: +mean.toFixed(3), max, m64: +m64.toFixed(3), x64 };
	}
	// check 4: sizes
	R.size = {};
	for (const w of [96, 200, 384, 800, 1400]) for (const n of ["kodim23", "kodim19"]) { const c = main.crops[`w${w}-${n}`]; R.size[`w${w}-${n}`] = { ...(await cmp(c, n === "kodim23" ? ref : refP)), seam: seams(c) }; }
	for (const k of ["1x3", "9x16", "1x1", "16x9", "3x1"]) { const c = main.crops[`ar${k}`]; R.size[`ar${k}`] = { ...(await cmp(c, { data: await resized(ref, c.w, c.h), w: c.w, h: c.h })), seam: seams(c) }; }
	for (const k of ["frac", "fracsize", "csszoom1.1", "csszoom0.9"]) { const c = main.crops[k]; R.size[k] = { ...(await cmp(c, ref)), seam: seams(c), px: `${c.w}x${c.h}` }; }
	for (const dpr of [2, 3, 1.1, 0.9, 1.25, 1.5]) {
		const v = await shoot(browser, doc(m, refCells(m, ["kodim23", "kodim19"])), dpr);
		if (dpr === 3 || dpr === 1.5) writeFileSync(join(dir, `${s}.dpr${dpr}.png`), v.png);
		const a = await cmp(v.crops["ref-kodim23"], ref), b = await cmp(v.crops["ref-kodim19"], refP);
		R.size[`dpr${dpr}`] = { mean: Math.max(a.mean, b.mean), max: Math.max(a.max, b.max), imean: Math.max(a.imean, b.imean), imax: Math.max(a.imax, b.imax), m64: Math.max(a.m64, b.m64), x64: Math.max(a.x64, b.x64), edge64: Math.max(a.edge64, b.edge64), seam: seams(v.crops["ref-kodim23"]), seamP: seams(v.crops["ref-kodim19"]) };
	}
	// check 5: flow
	R.flow = {};
	for (const k of ["n-inline", "n-block", "n-flex", "n-grid", "n-pct", "n-noattr", "n-pending", "n-lazy-nosrc", "n-picture"]) { const c = main.crops[k]; R.flow[k] = c.w === ref.w && c.h === ref.h ? await cmp(c, ref) : { sizeMismatch: `${c.w}x${c.h}` }; }
	const cref = { data: await sharp(ref.data, { raw: { width: ref.w, height: ref.h, channels: 3 } }).extract({ left: 64, top: 0, width: 256, height: 256 }).raw().toBuffer(), w: 256, h: 256 };
	const sref = { data: await resized(ref, 256, 256), w: 256, h: 256 };
	R.flow["n-cover vs centre-crop"] = await cmp(main.crops["n-cover"], cref);
	R.flow["n-cover vs stretched"] = await cmp(main.crops["n-cover"], sref);
	R.flow["n-cover-nobox vs stretched"] = await cmp(main.crops["n-cover-nobox"], sref);
	results[id] = R;
	const f = (o) => `${o.m64 ?? o.mean}/${o.x64 ?? o.max}`;
	console.log(s.padEnd(24), "bg", Object.entries(R.bg).map(([k, v]) => `${k} ${f(v)}`).join("  "));
	console.log(" ".repeat(24), "size", Object.entries(R.size).map(([k, v]) => `${k} ${f(v)} e${v.edge64 ?? ''}`).join("  "));
	console.log(" ".repeat(24), "seam", Object.entries(R.size).map(([k, v]) => `${k} r${v.seam.row} c${v.seam.col}`).join("  "));
	console.log(" ".repeat(24), "flow", Object.entries(R.flow).map(([k, v]) => `${k} ${v.sizeMismatch ?? f(v)}`).join("  "));
}
await browser.close();
writeFileSync(join(OUT, `check345${filter ? "-" + filter : ""}.json`), JSON.stringify(results, null, 1));
