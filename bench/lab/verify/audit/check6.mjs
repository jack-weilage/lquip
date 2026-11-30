// Check 6: print media, forced-colors, dark scheme; plus PDF output of a loaded image and an attr() injection probe.
import { METHODS, SHORT, method, attrs, launch, sharp, BLANK_GIF, OUT, BENCH, dataUrl, raw, diffRect } from "./lib.mjs";
import { join } from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";
const dir = join(OUT, "c6"); mkdirSync(dir, { recursive: true });
const jpg = dataUrl(join(BENCH, "images/corpus/kodim23.jpg"));
const browser = await launch();
const page = (m, on = true) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}</style>${on ? `<style>${m.css}</style>` : ""}</head><body>
<img ${attrs(m.payloads.kodim23, "position:absolute;left:8px;top:8px;width:384px;height:256px;display:block", on)} src="${BLANK_GIF}" width="512" height="341">
<img ${attrs(m.payloads.kodim23, "position:absolute;left:408px;top:8px;width:384px;height:256px;display:block", on)} src="${jpg}" width="512" height="341"></body></html>`;
async function shot(html, media, ctxOpts = {}) {
	const ctx = await browser.newContext({ viewport: { width: 800, height: 272 }, ...ctxOpts });
	const pg = await ctx.newPage();
	if (media) await pg.emulateMedia(media);
	await pg.setContent(html);
	await pg.waitForTimeout(200);
	const png = await pg.screenshot({ type: "png" });
	let pdf = null;
	if (media?.pdf) pdf = await pg.pdf({ width: "800px", height: "272px", printBackground: media.pdf === "bg" });
	await ctx.close();
	return { png, pdf };
}
const P = { x: 8, y: 8, w: 384, h: 256 }, L = { x: 408, y: 8, w: 384, h: 256 };
const res = {};
for (const id of METHODS) {
	const m = method(id), s = SHORT(id);
	const normal = await raw((await shot(page(m))).png);
	const off = await raw((await shot(page(m, false))).png);
	const pr = await shot(page(m), { media: "print" });
	const fc = await shot(page(m), { forcedColors: "active" });
	const fcOff = await shot(page(m, false), { forcedColors: "active" });
	const dk = await shot(page(m), { colorScheme: "dark" }, { colorScheme: "dark" });
	writeFileSync(join(dir, `${s}.forced.png`), fc.png);
	const rp = await raw(pr.png), rf = await raw(fc.png), rfo = await raw(fcOff.png), rd = await raw(dk.png);
	// PDF: does the loaded JPEG stay a JPEG (DCTDecode) and how large is the file?
	const ctx = await browser.newContext({ viewport: { width: 800, height: 272 } });
	const pg = await ctx.newPage();
	await pg.setContent(page(m)); await pg.waitForTimeout(200);
	const pdf = await pg.pdf({ width: "800px", height: "272px" });
	await pg.setContent(page(m, false)); await pg.waitForTimeout(200);
	const pdfOff = await pg.pdf({ width: "800px", height: "272px" });
	await ctx.close();
	const dct = (b) => (b.toString("latin1").match(/\/DCTDecode/g) ?? []).length;
	const flate = (b) => (b.toString("latin1").match(/\/Subtype\s*\/Image/g) ?? []).length;
	res[id] = {
		print_placeholder_vs_screen: diffRect(normal, rp, P), print_loaded_vs_screen: diffRect(normal, rp, L),
		forced_placeholder_vs_screen: diffRect(normal, rf, P), forced_placeholder_vs_noDecoder: diffRect(rfo, rf, P), forced_loaded_vs_noDecoder: diffRect(rfo, rf, L),
		dark_placeholder_vs_screen: diffRect(normal, rd, P), dark_loaded_vs_screen: diffRect(normal, rd, L),
		pdf: { bytes: pdf.length, images: flate(pdf), dct: dct(pdf) }, pdfNoDecoder: { bytes: pdfOff.length, images: flate(pdfOff), dct: dct(pdfOff) },
	};
	const r = res[id], f = (d) => `${d.mean}/${d.max}`;
	console.log(s.padEnd(24), `print ph ${f(r.print_placeholder_vs_screen)} img ${f(r.print_loaded_vs_screen)} | forced ph-vs-screen ${f(r.forced_placeholder_vs_screen)} ph-vs-none ${f(r.forced_placeholder_vs_noDecoder)} img-vs-none ${f(r.forced_loaded_vs_noDecoder)} | dark ph ${f(r.dark_placeholder_vs_screen)} img ${f(r.dark_loaded_vs_screen)} | pdf ${r.pdf.bytes}B imgs ${r.pdf.images} dct ${r.pdf.dct} (none: ${r.pdfNoDecoder.bytes}B imgs ${r.pdfNoDecoder.images} dct ${r.pdfNoDecoder.dct})`);
}
// attr() injection probe: decoders that paste the attribute into `background` as CSS. Does a url() in the attribute fetch?
for (const id of ["lab-tchigh-f265-n12x8", "lab-tchigh-pcm170-n10x7-q4", "lab-tclow-dct-d8", "lab-enc20-attr", "lab-priorart-lumagrid-4x3-attr"]) {
	const m = method(id);
	const ctx = await browser.newContext({ viewport: { width: 800, height: 300 } });
	const pg = await ctx.newPage();
	const hits = [];
	await pg.route("http://probe.test/**", (r) => { hits.push(r.request().url()); r.abort(); });
	const name = Object.keys(m.payloads.kodim23.attrs)[0];
	const vals = ["url(http://probe.test/a.png)", "image-set('http://probe.test/b.png' 1x)", "linear-gradient(red,blue)", "red", "1) , url(http://probe.test/c.png"];
	await pg.setContent(`<!doctype html><style>${m.css}</style>${vals.map((v, i) => `<img id="p${i}" ${name}="${v}" src="${BLANK_GIF}" style="display:block;width:100px;height:50px">`).join("")}`);
	await pg.waitForTimeout(300);
	const bgs = await pg.evaluate(() => [...document.images].map((i) => getComputedStyle(i).backgroundImage.slice(0, 60) + " | " + getComputedStyle(i).backgroundColor));
	console.log("inject", SHORT(id), "requests:", hits.length, JSON.stringify(bgs));
	res[`inject:${id}`] = { requests: hits, computed: bgs };
	await ctx.close();
}
await browser.close();
writeFileSync(join(OUT, "check6.json"), JSON.stringify(res, null, 1));
