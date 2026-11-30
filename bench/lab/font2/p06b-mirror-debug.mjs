// Where does the backdrop-filter ("mirror") variant deviate from its model? Error by position for one fuzz case.
import { basisMirror } from "./codec.mjs";
import { NAMES } from "./fontvq2.mjs";
import { bookFor, methodFor } from "./methods.mjs";
import { ALPHABET, closeBrowser, sharp, withPage } from "./lib.mjs";
const spec = { shape: "3x2", sigma: 0.85, mode: "mix", init: "ls", N: 24, edge: "mirror" };
const m = await methodFor(spec), b = await bookFor(spec);
let seed = 99; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
for (const [Ws, rw, rh] of [[9, 384, 384], [9, 384, 256], [5, 384, 300]]) {
	const W = Ws * 3, rowsExact = W / (rw / rh), Hs = Math.ceil((rowsExact - 0.05) / 2), H = Hs * 2;
	const idx = Array.from({ length: Ws * Hs }, () => Math.floor(rnd() * 90));
	const png = await withPage(`<!doctype html><style>html,body{margin:0;background:#fff}${m.css}</style><div ${NAMES[Ws - 1]}="${idx.map((k) => ALPHABET[k]).join("")}" style="position:absolute;left:0;top:0;width:${rw}px;height:${rh}px"></div>`, (page) => page.screenshot({ type: "png", clip: { x: 0, y: 0, width: rw, height: rh } }), { width: 400, height: 400 });
	const { data } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	const f = 4, w = rw / f, h = rh / f;
	const bx = basisMirror(W, W, w, 0.85), by = basisMirror(H, rowsExact, h, 0.85);
	const bands = Array.from({ length: 6 }, () => [0, 0, 0]);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		let mr = 0, got = 0;
		for (let j = 0; j < H; j++) { const wy = by[j][y]; if (wy < 1e-5) continue; for (let i = 0; i < W; i++) { const wg = wy * bx[i][x]; if (wg < 1e-6) continue; mr += wg * b.palette[b.book[idx[Math.floor(j / 2) * Ws + Math.floor(i / 3)]][(j % 2) * 3 + (i % 3)]][0]; } }
		for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) got += data[((y * f + dy) * rw + x * f + dx) * 3];
		const d = Math.abs(got / 16 - mr);
		const band = y < 2 ? 0 : y >= h - 2 ? 1 : x < 2 ? 2 : x >= w - 2 ? 3 : 4;
		bands[band][0] += d; bands[band][1]++; bands[band][2] = Math.max(bands[band][2], d);
	}
	console.log(`Ws ${Ws} box ${rw}x${rh} rows ${rowsExact.toFixed(2)} of ${H}: ` + ["top", "bottom", "left", "right", "interior"].map((n, i) => `${n} mean ${(bands[i][0] / bands[i][1]).toFixed(1)} max ${bands[i][2].toFixed(0)}`).join(" | "));
}
await closeBrowser();
