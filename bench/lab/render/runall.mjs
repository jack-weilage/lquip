// runall.mjs: run several methods (ids or a regex after --re), print one line each + landscape-only decoder size.
import { cssSizes, loadMethod, runMethod } from "../../lib/harness.mjs";
import { readdir } from "node:fs/promises";
const args = process.argv.slice(2);
let ids = args.filter((a) => !a.startsWith("--"));
const re = args.includes("--re") ? new RegExp(args[args.indexOf("--re") + 1]) : null;
if (re) ids = (await readdir(new URL("../../methods/", import.meta.url).pathname)).map((f) => f.replace(/\.mjs$/, "")).filter((f) => re.test(f));
const filterArg = args.includes("--images") ? args[args.indexOf("--images") + 1].split(",") : undefined;
for (const id of ids) {
	const t = performance.now();
	const r = await runMethod(id, { quiet: true, filter: filterArg });
	const m = await loadMethod(id);
	const a = r.aggregate;
	const land = m.landscapeCss ? cssSizes(m.landscapeCss) : r.css;
	console.log(`${id.padEnd(34)} dE ${a.dE.toFixed(2).padStart(5)} ssim ${a.ssim.toFixed(3)} psnr ${a.psnr.toFixed(2)} dEBlur ${a.dEBlur.toFixed(2).padStart(5)} | css(landscape) ${String(land?.raw ?? "-").padStart(6)}B raw ${String(land?.brotli ?? "-").padStart(5)}B br | ${m.element} | ${((performance.now() - t) / 1000).toFixed(0)}s${r.consoleErrors.length ? " ERR" : ""}`);
}
