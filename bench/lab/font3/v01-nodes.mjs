// Renders payloads with a nodes font in Chromium. usage: bun v01-nodes.mjs <font.ttf> '<json {bw,bh,e}>' '<json [[attr, payload, width, height, out.png], ...]>'
import { readFileSync, writeFileSync } from "node:fs";
import { withPage, closeBrowser } from "../font2/lib.mjs";
import { nodesCss } from "./nodescss.mjs";
const [ttf, specJson, casesJson] = process.argv.slice(2);
const spec = JSON.parse(specJson);
const url = `data:font/ttf;base64,${readFileSync(ttf).toString("base64")}`;
for (const [attr, payload, width, height, out, dpr] of JSON.parse(casesJson)) {
	const html = `<style>body{margin:0;background:#f0f}${nodesCss({ url, ...spec })}div{width:${width}px;height:${height}px}</style><div ${attr}="${payload}"></div>`;
	await withPage(html, async (page, errors) => {
		writeFileSync(out, await page.screenshot({ clip: { x: 0, y: 0, width, height } }));
		if (errors.length) console.log("errors", errors);
	}, { width: Math.max(800, width), height: Math.max(600, height), dpr: dpr ?? 1 });
}
await closeBrowser();
