// Usage: bun bcd-releases.mjs <data.json> — current / beta / nightly versions per browser, to interpret version numbers.
import { readFileSync } from "node:fs";
const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
for (const b of ["chrome", "firefox", "safari"]) {
	const rel = Object.entries(data.browsers[b].releases).filter(([, r]) => ["current", "beta", "nightly", "planned"].includes(r.status) || true).slice(-7);
	console.log(b + ": " + rel.map(([v, r]) => `${v}=${r.status}${r.release_date ? "@" + r.release_date : ""}`).join("  "));
}
