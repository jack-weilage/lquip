// montage.mjs <dir> <out.png> <cellIdxCsv> <fileCsv> [cell=440] [cols=4] [scale]
import { sharp, OUT } from "./lib.mjs";
import { join } from "node:path";
const [dir, out, cellsCsv, filesCsv, cellS = "440", colsS = "4", scaleS = "0.5"] = process.argv.slice(2);
const CELL = +cellS, COLS = +colsS, sc = +scaleS;
const cells = cellsCsv.split(",").map(Number), files = filesCsv.split(",");
const tw = Math.round(CELL * sc);
const comps = [];
for (let r = 0; r < files.length; r++) for (let c = 0; c < cells.length; c++) {
	const i = cells[c];
	const buf = await sharp(join(OUT, dir, files[r])).extract({ left: (i % COLS) * CELL, top: Math.floor(i / COLS) * CELL, width: CELL, height: CELL }).resize(tw, tw, { kernel: "lanczos3" }).png().toBuffer();
	comps.push({ input: buf, left: c * (tw + 4), top: r * (tw + 4) });
}
await sharp({ create: { width: cells.length * (tw + 4), height: files.length * (tw + 4), channels: 3, background: "#f0f" } }).composite(comps).png().toFile(join(OUT, out));
console.log(join(OUT, out));
