import { sharp, OUT } from "./lib.mjs";
import { join } from "node:path";
const ids = process.argv[2].split(",");
const which = process.argv[3] ?? "w96";
const rows = [];
for (const s of ids) {
	const f = join(OUT, "c345", `${s}.main.png`);
	const ex = (l, t, w, h, W, H, kernel = "nearest") => sharp(f).extract({ left: l, top: t, width: w, height: h }).resize(W, H, { kernel, fit: "fill" }).png().toBuffer();
	if (which === "w96") rows.push([await ex(8, 8, 384, 256, 384, 256), await ex(8, 420, 96, 64, 384, 256), await ex(1424, 420, 96, 144, 192, 288)]);
	else if (which === "ar") rows.push([await ex(2840, 420, 128, 384, 128, 384), await ex(2840, 1652, 384, 128, 384, 128), await ex(8, 8, 384, 256, 384, 256)]);
	else if (which === "big") rows.push([await ex(8, 420 + 72 + 141 + 264 + 541, 1400, 932, 600, 400, "lanczos3"), await ex(8 + 500, 420 + 72 + 141 + 264 + 541 + 300, 300, 200, 600, 400)]);
}
const H = Math.max(...rows.map((r) => Math.max(...await0(r))));
function await0(r) { return r.map(() => which === "big" ? 400 : which === "ar" ? 384 : 288); }
const comps = []; let y = 0;
for (const r of rows) { let x = 0; for (const b of r) { const m = await sharp(b).metadata(); comps.push({ input: b, left: x, top: y }); x += m.width + 6; } y += H + 6; }
await sharp({ create: { width: which === "big" ? 1212 : 990, height: y, channels: 3, background: "#f0f" } }).composite(comps).png().toFile(join(OUT, `v4-${which}-${process.argv[4] ?? "a"}.png`));
