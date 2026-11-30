// Writes harness methods for the font-as-decoder family. usage: node gen.mjs 3x2:24 3x3:12 ...  (shape:N[:sigma[:bookfile]])
import { writeFileSync } from "node:fs";
import { methodSource } from "./fontvq.mjs";
for (const spec of process.argv.slice(2)) {
	const [shape, N, sigma = "0.5", book = "", edge = ""] = spec.split(":");
	const [bw, bh] = shape.split("x").map(Number);
	const id = `lab-wildcards-fontvq-${shape}-n${N}${sigma !== "0.5" ? `-s${sigma.replace(".", "")}` : ""}${book ? `-${book.replace(/\.json$/, "").replace(/^book-/, "").replace(/^.*-(r\d+)$/, "$1")}` : ""}${edge ? `-${edge}` : ""}`;
	const opts = { N: Number(N), bw, bh, sigma: Number(sigma) };
	if (book) opts.book = book;
	if (edge) opts.edge = edge;
	writeFileSync(new URL(`../../methods/${id}.mjs`, import.meta.url), methodSource(id, opts));
	console.log("wrote", id);
}
