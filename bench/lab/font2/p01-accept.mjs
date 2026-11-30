// Probe 01: which table sets / containers does Chromium's font sanitizer accept for the COLRv0 decoder font?
// Renders all 90 codewords of a 3x2 codebook without blur and compares every cell centre with the codebook colour.
import { readFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";
import { ALPHABET, b64, closeBrowser, fontForBook, sharp, toWoff2, withPage } from "./lib.mjs";
const book = JSON.parse(readFileSync(new URL("../wildcards/book-3x2-N24-s0.5.json", import.meta.url), "utf8"));
const bw = 3, bh = 2, W = 10, H = 9, CELL = 16;
const text = ALPHABET.join("");
const variants = {
	"ttf full (os2 v3, name full, post, long loca, per-glyph hmtx, 5 cmap segs)": { opts: { name: "full", os2: 3, uniformHmtx: false, shortLoca: false }, contiguous: false },
	"full + short loca": { opts: { name: "full", os2: 3, uniformHmtx: false }, contiguous: false },
	"full + uniform hmtx": { opts: { name: "full", os2: 3, shortLoca: false }, contiguous: false },
	"full + os2 v0": { opts: { name: "full", os2: 0, uniformHmtx: false, shortLoca: false }, contiguous: false },
	"full + empty name": { opts: { name: "empty", os2: 3, uniformHmtx: false, shortLoca: false }, contiguous: false },
	"full + 1 cmap seg": { opts: { name: "full", os2: 3, uniformHmtx: false, shortLoca: false }, contiguous: true },
	"compact (all of the above)": { opts: {} },
};
const rows = [];
for (const [label, v] of Object.entries(variants)) {
	const ttf = fontForBook(book, bw, bh, v);
	for (const container of ["ttf-base64", "woff2-base64", "ttf-percent"]) {
		let url;
		if (container === "ttf-base64") url = `data:font/ttf;base64,${b64(ttf)}`;
		else if (container === "woff2-base64") url = `data:font/woff2;base64,${b64(toWoff2(ttf))}`;
		else url = `"data:font/ttf,${[...ttf].map((c) => ((c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || "-._~!*'()".includes(String.fromCharCode(c)) ? String.fromCharCode(c) : `%${c.toString(16).padStart(2, "0")}`)).join("")}"`;
		const css = `@font-face{font-family:q;src:url(${url})}div{position:absolute;left:0;top:0;width:${(W + 0.5) * bw * CELL}px;font:${bh * CELL}px/1 q;white-space:pre-wrap;line-break:anywhere}`;
		const res = await withPage(`<style>html,body{margin:0}${css}</style><div>${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</div>`, async (page, errors) => {
			const png = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: W * bw * CELL, height: H * bh * CELL } });
			const status = await page.evaluate(() => [...document.fonts].map((f) => f.status).join(","));
			return { png, errors, status };
		});
		const { data, info } = await sharp(res.png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
		let ok = 0, tot = 0, maxd = 0;
		for (let k = 0; k < 90; k++) for (let s = 0; s < bw * bh; s++) {
			const x = ((k % W) * bw + (s % bw) + 0.5) * CELL, y = (Math.floor(k / W) * bh + Math.floor(s / bw) + 0.5) * CELL;
			const p = (Math.floor(y) * info.width + Math.floor(x)) * 3;
			const d = Math.max(Math.abs(data[p] - book[k][s][0]), Math.abs(data[p + 1] - book[k][s][1]), Math.abs(data[p + 2] - book[k][s][2]));
			maxd = Math.max(maxd, d); tot++; if (d <= 1) ok++;
		}
		const cssBytes = Buffer.byteLength(css);
		rows.push(`${label} | ${container} | font ${container.startsWith("woff2") ? toWoff2(ttf).length : ttf.length} B | css ${cssBytes} raw / ${brotliCompressSync(Buffer.from(css)).length} br | status ${res.status} | cells ok ${ok}/${tot} maxdiff ${maxd} ${res.errors.length ? "| " + res.errors[0].slice(0, 80) : ""}`);
	}
}
await closeBrowser();
console.log(rows.join("\n"));
