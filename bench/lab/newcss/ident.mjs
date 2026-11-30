// Pixel-identity checker: renders many 20-bit payloads with a reference decoder and with candidates, in one Chromium,
// and reports per-candidate differing pixels. Usage: bun ident.mjs  (edit `candidates` or import from other scripts)
import { createRequire } from "node:module";
import sharp from "sharp";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

export async function shoot(browser, css, values, { w = 150, h = 100, cols = 16, carrier = (v) => `style="--lqip:${v - 2 ** 19};WH"`, tag = "img" } = {}) {
	const rows = Math.ceil(values.length / cols);
	const page = await browser.newPage({ viewport: { width: cols * w, height: rows * h }, deviceScaleFactor: 1 });
	const blank = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
	const cells = values.map((v, i) => {
		const pos = `position:absolute;left:${(i % cols) * w}px;top:${Math.floor(i / cols) * h}px;width:${w}px;height:${h}px`;
		let c = carrier(v);
		c = c.includes("WH") ? c.replace("WH", pos) : `${c} style="${pos}"`;
		return tag === "img" ? `<img ${c} src="${blank}">` : `<${tag} ${c}></${tag}>`;
	});
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${css}</style>${cells.join("")}`);
	const png = await page.screenshot({ type: "png" });
	await page.close();
	const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	return { data, info };
}
export function diff(a, b) {
	let px = 0, max = 0;
	for (let i = 0; i < a.data.length; i += 3) {
		const m = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
		if (m) { px++; if (m > max) max = m; }
	}
	return { px, total: a.data.length / 3, max };
}
export function sampleValues(n, seed = 1) {
	// deterministic LCG; first 256 values sweep every base colour with random cells
	let s = seed >>> 0;
	const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
	const out = [];
	for (let i = 0; i < n; i++) out.push(i < 256 ? ((Math.floor(rnd() * 4096) << 8) | i) : Math.floor(rnd() * 2 ** 20));
	return out;
}
export async function compare(reference, candidates, opts = {}) {
	const browser = await chromium.launch();
	const values = opts.values ?? sampleValues(opts.n ?? 512);
	const ref = await shoot(browser, reference, values, opts);
	const res = {};
	for (const [name, c] of Object.entries(candidates)) {
		const css = typeof c === "string" ? c : c.css;
		const shot = await shoot(browser, css, values, { ...opts, ...(typeof c === "string" ? {} : c.opts) });
		res[name] = diff(ref, shot);
		console.log(`${name.padEnd(28)} ${String(Buffer.byteLength(css)).padStart(5)}B  diff px ${res[name].px}/${res[name].total} max ${res[name].max}`);
	}
	await browser.close();
	return res;
}
