// Cross-check without tracing: RecalcStyleDuration / LayoutDuration from CDP Performance.getMetrics only, 200 unique
// placeholders, same page as bench1 n200. bun notrace.mjs <reps> [ids...] -> prints median [min..max] µs per element.
import { chromium, loadMethod, pageHtml, writePage, idle, waitContent, median } from "./lib.mjs";
const reps = +(process.argv[2] ?? 5);
const ids = process.argv.length > 3 ? process.argv.slice(3) : ["flat", "baseline", "lab-enc20-prop", "lab-enc20-fn", "lab-tclow-dct-d10", "lab-tchigh-s149-n12x8", "lab-font2-n24"];
const browser = await chromium.launch();
const res = {};
for (let rep = 0; rep < reps; rep++) {
	for (const id of [...ids].sort(() => Math.random() - 0.5)) {
		const m = await loadMethod(id);
		const page = await browser.newPage({ viewport: { width: 3000, height: 4000 }, deviceScaleFactor: 1 });
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Performance.enable");
		await page.goto(writePage(pageHtml(m, 200), `nt-${id}`));
		await waitContent(page);
		await idle(page, 100);
		const gm = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
		(res[id] ??= []).push({ recalc: (gm.RecalcStyleDuration * 1e6) / 200, layout: (gm.LayoutDuration * 1e6) / 200 });
		await page.context().close();
	}
}
for (const [id, rs] of Object.entries(res)) {
	const f = (k) => { const v = rs.map((r) => r[k]).sort((a, b) => a - b); return `${median(v).toFixed(0)} [${v[0].toFixed(0)}..${v[v.length - 1].toFixed(0)}]`; };
	console.log(id.padEnd(30), "recalc µs/el", f("recalc").padEnd(22), "layout µs/el", f("layout"));
}
await browser.close();
