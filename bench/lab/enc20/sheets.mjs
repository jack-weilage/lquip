// Contact sheets small enough to inspect: 12 images per sheet. Columns: source, then each method.
// Usage: bun bench/lab/enc20/sheets.mjs id1,id2,... [--corpus holdout] [--prefix name]
import { join } from "node:path";
import { contactSheet, loadCorpus } from "../../lib/harness.mjs";
const args = process.argv.slice(2);
const ids = args[0].split(",");
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const corpus = opt("corpus", "corpus");
const prefix = opt("prefix", "sheet");
const per = Number(opt("per", 12));
const images = await loadCorpus(undefined, corpus);
for (let i = 0; i < images.length; i += per) {
	const filter = images.slice(i, i + per).map((im) => im.name);
	const output = join(import.meta.dirname, "sheets", `${prefix}-${corpus}-${String(i / per + 1).padStart(2, "0")}.png`);
	console.log(await contactSheet(ids, { filter, corpus, tile: Number(opt("tile", 128)), output }), filter.join(" "));
}
