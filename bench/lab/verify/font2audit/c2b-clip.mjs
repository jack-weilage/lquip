// Check 2b: real clipboard after Ctrl+A / Ctrl+C on a secure origin, and PDF size against a gradient method and a flat colour.
import { chromium, items, esc } from "./lib.mjs";
const f = await items("lab-font2-n24", "corpus", 6);
const g = await items("lab-tclow-dct-d10", "corpus", 6);
const pageFont = `<!doctype html><html lang=en><head><meta charset=utf-8><title>t</title><style>${f.css}</style></head><body><p>Hello before.</p>${f.items.map((i) => `<div ${i.attr}="${esc(i.text)}" style="width:240px;aspect-ratio:${i.w}/${i.h};margin:4px"></div>`).join("")}<p>Hello after.</p></body></html>`;
const pageGrad = `<!doctype html><html lang=en><head><meta charset=utf-8><title>t</title><style>${g.css}</style></head><body><p>Hello before.</p>${g.items.map((i) => `<img style="${esc(i.style)};width:240px;aspect-ratio:${i.w}/${i.h};margin:4px;display:block" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">`).join("")}<p>Hello after.</p></body></html>`;
const pageFlat = `<!doctype html><html lang=en><head><meta charset=utf-8><title>t</title></head><body><p>Hello before.</p>${f.items.map((i) => `<div style="background:#876;width:240px;aspect-ratio:${i.w}/${i.h};margin:4px"></div>`).join("")}<p>Hello after.</p></body></html>`;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 800, height: 900 } });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://localhost" }).catch((e) => console.log("perm", String(e)));
for (const [label, html, payloads] of [["font2-n24", pageFont, f.items.map((i) => i.text)], ["tclow-dct-d10", pageGrad, []], ["flat", pageFlat, []]]) {
	const page = await ctx.newPage();
	await page.route("http://localhost/p", (r) => r.fulfill({ contentType: "text/html", body: html }));
	await page.goto("http://localhost/p");
	await page.evaluate(() => document.fonts.ready);
	await page.evaluate(() => navigator.clipboard.writeText("SENTINEL"));
	await page.keyboard.press("Control+A"); await page.keyboard.press("Control+C");
	await page.waitForTimeout(200);
	const text = await page.evaluate(() => navigator.clipboard.readText());
	const html2 = await page.evaluate(async () => { const a = await navigator.clipboard.read(); for (const i of a) if (i.types.includes("text/html")) return await (await i.getType("text/html")).text(); return ""; });
	const pdf = await page.pdf({ printBackground: true });
	const pdfNoBg = await page.pdf({ printBackground: false });
	console.log(label, JSON.stringify({ clipboardText: text, textHits: payloads.filter((p) => text.includes(p)).length, htmlLen: html2.length, htmlHits: payloads.filter((p) => html2.replaceAll("&amp;", "&").includes(p)).length, htmlHasAttrs: /<div [a-z]="/.test(html2), pdfBytes: pdf.length, pdfNoBgBytes: pdfNoBg.length }));
	if (label === "font2-n24") console.log("clipboard html sample:", html2.slice(0, 400));
	await page.close();
}
await browser.close();
