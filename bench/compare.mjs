// Usage: bun bench/compare.mjs [--sheet a,b,c] [--images x,y] [--corpus holdout] [--no-lab]
// Prints a table of every method with a full-corpus results.json, sorted by dE.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { contactSheet, OUT_DIR } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const option = (name) => {
	const index = args.indexOf(`--${name}`);
	return index === -1 ? undefined : args[index + 1];
};
const corpus = option("corpus") ?? "corpus";
const resultsFile = corpus === "corpus" ? "results.json" : `results.${corpus}.json`;
const rows = [];
for (const entry of await readdir(OUT_DIR, { withFileTypes: true })) {
	if (!entry.isDirectory()) continue;
	if (args.includes("--no-lab") && entry.name.startsWith("lab-")) continue;
	try {
		rows.push(JSON.parse(await readFile(join(OUT_DIR, entry.name, resultsFile), "utf8")));
	} catch {}
}
rows.sort((a, b) => a.aggregate.dE - b.aggregate.dE);
console.log(
	[
		"method".padEnd(28),
		"dE↓".padStart(6),
		"ssim↑".padStart(6),
		"psnr↑".padStart(6),
		"dEBlur↓".padStart(7),
		"B/img".padStart(6),
		"maxB".padStart(5),
		"cssRaw".padStart(7),
		"cssBr".padStart(6),
		"el".padStart(4),
	].join(" "),
);
for (const r of rows) {
	const a = r.aggregate;
	console.log(
		[
			r.id.padEnd(28),
			a.dE.toFixed(2).padStart(6),
			a.ssim.toFixed(3).padStart(6),
			a.psnr.toFixed(2).padStart(6),
			a.dEBlur.toFixed(2).padStart(7),
			a.bytesMean.toFixed(1).padStart(6),
			String(a.bytesMax).padStart(5),
			String(r.css?.raw ?? "-").padStart(7),
			String(r.css?.brotli ?? "-").padStart(6),
			(r.oracle ? "orcl" : r.element).padStart(4),
		].join(" "),
	);
}
const sheet = option("sheet");
if (sheet)
	console.log(
		"sheet:",
		await contactSheet(sheet.split(","), { filter: option("images")?.split(","), corpus }),
	);
