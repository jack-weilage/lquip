// Where does the full render differ from the JS model? Corpus payloads at the harness size (384x256 / 256x384):
// mean |channel difference| in the outer band (within half a cell of the element edge) and in the interior.
//   bun bench/lab/verify/tchigh-report/where.mjs [config ...]
import { createRequire } from "node:module";
import sharp from "sharp";
import { configs } from "../../tchigh/configs.mjs";
import { build } from "../../tchigh/gen.mjs";
import { recordedPayloads } from "./exact.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const browser = await chromium.launch();
const names = process.argv.slice(2).filter((a) => configs[a]);
for (const name of names.length ? names : ["s149-n12x8", "s149-n12x8-blobs", "f265-n12x8", "pcm170-n10x7-q4"]) {
	const codec = await build(configs[name]);
	const [nx, ny] = codec.cfg.nodes;
	const list = recordedPayloads(codec, name).filter((p) => p.label.startsWith("corpus")).slice(0, 24);
	const W = 384, H = 256, cols = 4, cw = W + 8, ch = H + 8;
	const page = await browser.newPage({ viewport: { width: cols * cw, height: Math.ceil(list.length / cols) * ch }, deviceScaleFactor: 1 });
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style><style>${codec.css}</style>${list.map((p, i) => `<img l="${p.text}" style="position:absolute;left:${(i % cols) * cw}px;top:${Math.floor(i / cols) * ch}px;width:${W}px;height:${H}px" src="${GIF}">`).join("")}`);
	const shot = await sharp(await page.screenshot({ type: "png" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	const s = { edge: [0, 0, 0], inner: [0, 0, 0] };
	const bx = W / nx / 2, by = H / ny / 2;
	list.forEach((p, i) => {
		const model = codec.render(p.idx, W, H);
		for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
			const g = x < bx || x >= W - bx || y < by || y >= H - by ? s.edge : s.inner;
			for (let c = 0; c < 3; c++) {
				const d = Math.abs(shot.data[((Math.floor(i / cols) * ch + y) * shot.info.width + (i % cols) * cw + x) * 3 + c] - model[(y * W + x) * 3 + c] * 255);
				g[0] += d; g[1]++; if (d > g[2]) g[2] = d;
			}
		}
	});
	console.log(`${name.padEnd(18)} 384x256, 24 corpus payloads: outer half-cell band mean ${(s.edge[0] / s.edge[1]).toFixed(2)} max ${s.edge[2].toFixed(1)} | interior mean ${(s.inner[0] / s.inner[1]).toFixed(2)} max ${s.inner[2].toFixed(1)} | all mean ${((s.edge[0] + s.inner[0]) / (s.edge[1] + s.inner[1])).toFixed(2)}`);
}
await browser.close();
