// Model-side reference rows: tclow configs with the critic's colour metrics.  bun base.mjs dct-d8 dct-d10 ...
import { configs } from "../../tclow/configs.mjs";
import { build } from "../../tclow/gen.mjs";
import { agg, fmt, loadSet, scoreModel } from "./common.mjs";
const images = await loadSet("corpus");
for (const name of process.argv.slice(2)) {
	const codec = await build(configs[name]);
	const rows = images.map((img) => { const e = codec.encodeLab(img.lab32, img.w32, img.h32); return scoreModel(img, (w, h) => codec.render(e.payload, w, h)); });
	console.log(`${name.padEnd(10)} ${fmt(agg(rows))} | ${codec.bits.toFixed(1)} bits`);
}
