// Prints layout, slope tables and stylesheet size of chroma-lab configs.   bun info.mjs d16-cfl-mix ... [--css]
import { brotliCompressSync } from "node:zlib";
import { configs } from "./configs.mjs";
import { build } from "./gen.mjs";
for (const name of process.argv.slice(2).filter((a) => configs[a])) {
	const c = await build(configs[name]);
	console.log(`${name}: ${c.layout}\n   slopes ${c.cfl.map((s) => `${s.id} [${s.table.map((v) => v.toFixed(3)).join(", ")}]`).join("  ")} | css ${c.css.length} B raw, ${brotliCompressSync(Buffer.from(c.css)).length} B brotli`);
	if (process.argv.includes("--css")) console.log(c.css);
}
