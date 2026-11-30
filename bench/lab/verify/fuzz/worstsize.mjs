// The worst edge payloads of edgerender.mjs at three box sizes: is the larger model/browser gap a small-box effect?
import sharp from "sharp";
import { chromium, GIF } from "./lib.mjs";
import { all } from "./methods.mjs";
const worst = { "lab-tclow-dct-d8": ["94930543"], "lab-tclow-dct-d10": ["575", "383"], "lab-tclow-dct-d16": ["3771062225858559", "8766887244595199"], "lab-critic-prog-p16-l15-f19": ["4163406596488961", "6686396250950401"] };
const browser = await chromium.launch();
for (const m of await all()) {
	if (!worst[m.id]) continue;
	for (const N of worst[m.id]) {
		const parts = [];
		for (const [w, h] of [[96, 64], [192, 128], [384, 256], [128, 192]]) {
			const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
			await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${m.css}</style><img l="${N}" style="position:absolute;left:0;top:0;width:${w}px;height:${h}px" src="${GIF}">`);
			const shot = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer();
			await page.close();
			const model = m.render(Number(N), w, h);
			let s = 0, mx = 0, over4 = 0;
			for (let i = 0; i < shot.length; i++) { const d = Math.abs(shot[i] - Math.min(255, Math.max(0, model[i] * 255))); s += d; if (d > mx) mx = d; if (d > 4) over4++; }
			parts.push(`${w}x${h}: mean ${(s / shot.length).toFixed(2)} max ${mx.toFixed(1)} >4: ${((over4 / shot.length) * 100).toFixed(2)}%`);
		}
		console.log(`${m.id} ${N} | ${parts.join(" | ")}`);
	}
}
await browser.close();
