// Check 2: does the payload text leak? 6 placeholders (n24) between two real paragraphs.
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { chromium, items, esc, OUT, raw, diff } from "./lib.mjs";
const { css, items: it } = await items("lab-font2-n24", "corpus", 6);
const cssNoAlt = css.replaceAll('/""}', "}");
const body = (extra = "") => `<p id=p1>Hello before.</p>${it.map((i) => `<div ${i.attr}="${esc(i.text)}" ${extra} style="width:240px;aspect-ratio:${i.w}/${i.h};margin:4px"></div>`).join("")}<p id=p2>Hello after.</p>`;
const page0 = (c, extra) => `<!doctype html><html lang=en><head><meta charset=utf-8><title>t</title><style>${c}</style></head><body>${body(extra)}</body></html>`;
const browser = await chromium.launch();
const res = {};
const hits = (s) => it.filter((i) => s.includes(i.text)).length;
// partial hits: any 6-char window of any payload
const partial = (s) => it.filter((i) => { for (let k = 0; k + 6 <= i.text.length; k++) if (s.includes(i.text.slice(k, k + 6))) return true; return false; }).length;
for (const [label, c] of [["shipped (content:attr()/\"\")", css], ["without the empty alt", cssNoAlt]]) {
	const ctx = await browser.newContext({ viewport: { width: 800, height: 900 } });
	await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
	const page = await ctx.newPage();
	await page.setContent(page0(c, ""));
	await page.evaluate(() => document.fonts.ready);
	const r = {};
	const before = await page.screenshot();
	r.innerText = hits(await page.evaluate(() => document.body.innerText));
	r.textContent = hits(await page.evaluate(() => document.body.textContent));
	r.outerHTML_attr = hits(await page.evaluate(() => document.documentElement.outerHTML.replaceAll("&amp;", "&")));
	// select all
	await page.keyboard.press("Control+A");
	r.selectionToString = hits(await page.evaluate(() => getSelection().toString()));
	const sel = await page.screenshot();
	r.selectAllVisualDiff = diff(await raw(before), await raw(sel));
	await page.keyboard.press("Control+C");
	let clip = null; try { clip = await page.evaluate(() => navigator.clipboard.readText()); } catch (e) { clip = null; r.clipboardErr = String(e).slice(0, 80); }
	if (clip != null) { r.clipboardText = hits(clip); r.clipboardPartial = partial(clip); r.clipboardLen = clip.length; r.clipboardSample = clip.slice(0, 60); }
	// copy event html payload
	r.copyHtml = await page.evaluate(async () => { try { const itms = await navigator.clipboard.read(); for (const i of itms) if (i.types.includes("text/html")) return await (await i.getType("text/html")).text(); } catch (e) { return "ERR " + e; } return ""; });
	r.copyHtmlHits = hits(r.copyHtml.replaceAll("&amp;", "&")); r.copyHtmlLen = r.copyHtml.length; delete r.copyHtml;
	await page.evaluate(() => getSelection().removeAllRanges());
	// window.find
	r.windowFind = await page.evaluate((texts) => texts.filter((t) => { getSelection().removeAllRanges(); return window.find(t.slice(0, 5), true, false, true); }).length, it.map((i) => i.text));
	r.windowFindControl = await page.evaluate(() => window.find("Hello after"));
	// accessibility tree (CDP full AX tree, incl. ignored nodes)
	const cdp = await ctx.newCDPSession(page);
	await cdp.send("Accessibility.enable");
	const ax = await cdp.send("Accessibility.getFullAXTree");
	const axs = JSON.stringify(ax);
	r.axNodes = ax.nodes.length; r.axHits = hits(axs.replaceAll("\\\\", "\\")); r.axPartial = partial(axs.replaceAll("\\\\", "\\"));
	r.axRoles = Object.entries(ax.nodes.reduce((a, n) => { const k = `${n.role?.value}${n.ignored ? "(ignored)" : ""}`; a[k] = (a[k] ?? 0) + 1; return a; }, {})).map(([k, v]) => `${k}:${v}`).join(" ");
	r.axNames = ax.nodes.filter((n) => n.name?.value).map((n) => `${n.role?.value}=${n.name.value.slice(0, 24)}`).slice(0, 12);
	// DOM snapshot text (what layout-text scrapers such as DOMSnapshot.captureSnapshot see)
	const snap = await cdp.send("DOMSnapshot.captureSnapshot", { computedStyles: [] });
	r.domSnapshotLayoutTextHits = hits(snap.strings.join("\n"));
	const lt = snap.documents[0].layout.text.map((i) => snap.strings[i]).filter(Boolean);
	r.layoutTextHits = hits(lt.join("\n")); r.layoutTextSample = lt.slice(0, 4);
	// print to PDF -> text extraction
	const pdf = await page.pdf({ printBackground: false });
	writeFileSync(`${OUT}/c2-${label.startsWith("shipped") ? "shipped" : "noalt"}.pdf`, pdf);
	const txt = execFileSync("pdftotext", ["-layout", `${OUT}/c2-${label.startsWith("shipped") ? "shipped" : "noalt"}.pdf`, "-"]).toString();
	r.pdfTextHits = hits(txt); r.pdfTextPartial = partial(txt); r.pdfText = txt.replace(/\s+/g, " ").trim().slice(0, 200);
	r.pdfBytes = pdf.length;
	// print: is the placeholder drawn? rasterise page 1 with pdftoppm if present
	try { execFileSync("pdftoppm", ["-png", "-r", "50", "-f", "1", "-l", "1", `${OUT}/c2-${label.startsWith("shipped") ? "shipped" : "noalt"}.pdf`, `${OUT}/c2-${label.startsWith("shipped") ? "shipped" : "noalt"}-print`]); r.printPng = "written"; } catch (e) { r.printPng = "pdftoppm failed"; }
	// translate=no / translate attribute: only checks that nothing changes structurally
	res[label] = r;
	await ctx.close();
}
// spellcheck/translation proxies: is the generated text exposed to Range/TreeWalker APIs?
{
	const page = await browser.newPage();
	await page.setContent(page0(css, "translate=yes lang=de"));
	await page.evaluate(() => document.fonts.ready);
	res.treeWalkerTextNodes = await page.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const a = []; while (w.nextNode()) a.push(w.currentNode.data); return a; });
	res.caretRangeFromPointInsidePlaceholder = await page.evaluate(() => { const d = document.querySelector("div"); const b = d.getBoundingClientRect(); const r = document.caretRangeFromPoint(b.x + 30, b.y + 30); return r ? `${r.startContainer.nodeName}:${r.startOffset}` : null; });
	res.elementFromPoint = await page.evaluate(() => { const d = document.querySelector("div"); const b = d.getBoundingClientRect(); return document.elementFromPoint(b.x + 30, b.y + 30).tagName; });
	// double-click inside a placeholder (word selection)
	const b = await page.evaluate(() => { const r = document.querySelector("div").getBoundingClientRect(); return { x: r.x, y: r.y }; });
	await page.mouse.dblclick(b.x + 40, b.y + 40);
	res.dblclickSelection = await page.evaluate(() => getSelection().toString());
	// drag-select across placeholders
	await page.mouse.move(5, 5); await page.mouse.down(); await page.mouse.move(600, 850, { steps: 8 }); await page.mouse.up();
	res.dragSelection = hits(await page.evaluate(() => getSelection().toString()));
	await page.close();
}
await browser.close();
console.log(JSON.stringify(res, null, 1));
