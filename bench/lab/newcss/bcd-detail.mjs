// Usage: bun bcd-detail.mjs <data.json> <path>... — dumps the support statements (incl. flags/notes) for sub-trees.
import { readFileSync } from "node:fs";
const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
const get = (p) => p.split(".").reduce((o, k) => o?.[k], data);
const one = (s) => (Array.isArray(s) ? s : [s]).map((e) => `${e.version_added}${e.flags ? "[flag " + e.flags.map((f) => f.name).join("+") + "]" : ""}${e.prefix ? "[" + e.prefix + "]" : ""}${e.alternative_name ? "[as " + e.alternative_name + "]" : ""}${e.partial_implementation ? "[partial]" : ""}${e.notes ? " notes: " + [].concat(e.notes).join(" | ").replace(/<[^>]+>/g, "").slice(0, 160) : ""}`).join(" ; ");
const walk = (p, node, depth) => {
	if (node.__compat) console.log(`${p}\n    chrome: ${one(node.__compat.support.chrome)}\n    firefox: ${one(node.__compat.support.firefox)}\n    safari: ${one(node.__compat.support.safari)}`);
	if (depth > 0) for (const k of Object.keys(node)) if (k !== "__compat") walk(`${p}.${k}`, node[k], depth - 1);
};
for (const p of process.argv.slice(3)) { const n = get(p); if (!n) console.log(p, "MISSING"); else walk(p, n, 2); }
