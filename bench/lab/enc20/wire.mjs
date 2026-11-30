// What the carrier costs on the wire: 98 realistic <img> tags (payloads of the recommended encoder
// on corpus + holdout) serialised with each carrier, raw / gzip-9 / brotli-11, per image.
import { readFileSync } from "node:fs";
import { brotliCompressSync, gzipSync } from "node:zlib";
const values = [];
for (const f of ["results.json", "results.holdout.json"]) {
	const r = JSON.parse(readFileSync(new URL(`../../out/lab-enc20-cast/${f}`, import.meta.url), "utf8"));
	for (const p of r.perImage) values.push([p.name, Number(p.payload.match(/--lqip:(-?\d+)/)[1])]);
}
const page = (carrier) => values.map(([name, v], i) => `<li><a href="/photos/${name}"><img src="/media/${name}-${(i * 2654435761 >>> 0).toString(36)}.jpg" width="${1200 + (i % 5) * 80}" height="${800 + (i % 3) * 100}" alt="" loading="lazy"${carrier(v)}></a></li>`).join("\n");
const carriers = {
	"no placeholder": () => "",
	'style="--lqip:N"': (v) => ` style="--lqip:${v}"`,
	'l="N"': (v) => ` l="${v}"`,
	"l=N (unquoted)": (v) => ` l=${v}`,
	'data-l="N"': (v) => ` data-l="${v}"`,
	'l="N" unsigned': (v) => ` l="${v + 2 ** 19}"`,
};
let base;
for (const [name, c] of Object.entries(carriers)) {
	const b = Buffer.from(page(c));
	const s = { raw: b.length, gzip: gzipSync(b, { level: 9 }).length, br: brotliCompressSync(b).length };
	base ??= s;
	console.log(`${name.padEnd(18)} per image: raw ${((s.raw - base.raw) / values.length).toFixed(1)} B  gzip ${((s.gzip - base.gzip) / values.length).toFixed(1)} B  brotli ${((s.br - base.br) / values.length).toFixed(1)} B`);
}
