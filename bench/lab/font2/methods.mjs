// font2: harness-method factory. methodFor({ shape, N, sigma, mode, P, K, edge }) -> { css, encode, element, bits }.
// Codebooks come from frozen files in ./books when present, else from the training cache (trained on demand).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { paletteBook, trainBook } from "./codec.mjs";
import { make } from "./fontvq2.mjs";
export const UNI = [6, 12, 24, 48, 96, 192];
export async function bookFor({ shape, sigma = 0.5, mode = "means", P = 64, K = 90, lambda = 0.02, Ns = UNI, cw = 1 }) {
	const [bw, bh] = shape.split("x").map(Number);
	const name = `${shape}-s${sigma}-${mode}${mode === "ls" || mode === "mix" ? lambda : ""}-K${K}-P${P}${cw !== 1 ? `-cw${cw}` : ""}${Ns === UNI ? "" : `-N${Ns.join("_")}`}`;
	const file = new URL(`./books/${name}.json`, import.meta.url);
	if (existsSync(file)) return { bw, bh, ...JSON.parse(readFileSync(file, "utf8")) };
	const pb = paletteBook(await trainBook({ bw, bh, Ns, sigma, mode, K, lambda, cw }), P);
	mkdirSync(new URL("./books/", import.meta.url), { recursive: true });
	writeFileSync(file, JSON.stringify({ palette: pb.palette, book: pb.book }));
	return { bw, bh, palette: pb.palette, book: pb.book };
}
export async function methodFor(spec) {
	const b = await bookFor(spec);
	const book8 = b.book.map((e) => e.map((i) => b.palette[i]));
	return make({ bw: b.bw, bh: b.bh, N: spec.N, sigma: spec.renderSigma ?? spec.sigma ?? 0.5, book8, palette: b.palette, edge: spec.edge ?? "key", init: spec.init ?? (spec.mode === "ls" ? "ls" : "means"), sweeps: spec.sweeps ?? 8, long: spec.long ?? 32, tag: spec.tag ?? "div" });
}
