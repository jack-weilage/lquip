// Extended metrics (the critic's) for judged methods, from per-set render copies, and a least-squares fit of the
// blind judges' mean scores.   bun bench/lab/verify/judged/metrics.mjs <rendersDir> [scores.json ...]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadCorpus, score } from "../../../lib/harness.mjs";
import { measure } from "../../critic/metrics.mjs";

const HERE = import.meta.dirname;
export async function metricsFor(rendersDir, id, corpus, names) {
	const images = (await loadCorpus(names, corpus)).filter((i) => !names || names.includes(i.name));
	const acc = {};
	for (const image of images) {
		const png = join(rendersDir, corpus, id, `${image.name}.png`);
		const m = { ...(await score(image, readFileSync(png))), ...(await measure(image.path, png)) };
		for (const [k, v] of Object.entries(m)) acc[k] = (acc[k] ?? 0) + v / images.length;
	}
	acc.sat = acc.satOut / acc.satSrc;
	return acc;
}
export function fit(rows, keys) {
	// ordinary least squares with intercept
	const X = rows.map((r) => [1, ...keys.map((k) => r.m[k])]);
	const y = rows.map((r) => r.score);
	const n = keys.length + 1;
	const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => X.reduce((s, x) => s + x[i] * x[j], 0)));
	const b = Array.from({ length: n }, (_, i) => X.reduce((s, x, r) => s + x[i] * y[r], 0));
	for (let i = 0; i < n; i++) {
		let p = i;
		for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
		[A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
		for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
	}
	const w = new Array(n).fill(0);
	for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * w[c]; w[i] = s / A[i][i]; }
	const pred = X.map((x) => x.reduce((s, v, i) => s + v * w[i], 0));
	const my = y.reduce((a, c) => a + c, 0) / y.length;
	const r2 = 1 - y.reduce((s, v, i) => s + (v - pred[i]) ** 2, 0) / y.reduce((s, v) => s + (v - my) ** 2, 0);
	return { w, pred, r2 };
}
if (import.meta.main) {
	const [rendersDir, ...scoreFiles] = process.argv.slice(2);
	const cacheFile = join(HERE, "metrics-cache.json");
	const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
	const rows = [];
	for (const file of scoreFiles) {
		for (const s of JSON.parse(readFileSync(file, "utf8"))) {
			const m = {};
			for (const corpus of ["corpus", "holdout"]) {
				const k = `${s.id}|${corpus}`;
				cache[k] ??= await metricsFor(rendersDir, s.id, corpus);
				for (const [key, v] of Object.entries(cache[k])) m[key] = (m[key] ?? 0) + v / 2;
				writeFileSync(cacheFile, JSON.stringify(cache));
			}
			rows.push({ ...s, m });
		}
	}
	const show = (keys) => {
		const f = fit(rows, keys);
		// leave-one-out
		let sse = 0, sst = 0;
		const my = rows.reduce((a, r) => a + r.score, 0) / rows.length;
		rows.forEach((r, i) => {
			const g = fit(rows.filter((_, j) => j !== i), keys);
			const p = [1, ...keys.map((k) => r.m[k])].reduce((s, v, j) => s + v * g.w[j], 0);
			sse += (p - r.score) ** 2; sst += (r.score - my) ** 2;
		});
		console.log(`${keys.join(" + ").padEnd(40)} R2 ${f.r2.toFixed(3)}  LOO-R2 ${(1 - sse / sst).toFixed(3)}  w = ${f.w.map((v) => v.toFixed(3)).join(", ")}`);
		return f;
	};
	for (const keys of [["dE"], ["ssim"], ["dEBlur"], ["chroma"], ["spur"], ["msssim"], ["trans"], ["dE", "chroma"], ["chroma", "spur"], ["dE", "chroma", "spur"], ["dEBlur", "chroma", "spur"], ["chroma", "spur", "trans"], ["chroma", "spur", "msssim"], ["chroma", "cast", "spur", "trans"], ["dE", "chroma", "cast", "spur"]]) show(keys);
	const best = show(["chroma", "spur", "trans"]);
	rows.map((r, i) => ({ r, p: best.pred[i] })).sort((a, b) => b.r.score - a.r.score).forEach(({ r, p }) => console.log(`${r.id.padEnd(38)} judged ${r.score.toFixed(1)} pred ${p.toFixed(1)} | dE ${r.m.dE.toFixed(2)} chroma ${r.m.chroma.toFixed(2)} cast ${r.m.cast.toFixed(2)} spur ${r.m.spur.toFixed(2)} trans ${r.m.trans.toFixed(2)} ssim ${r.m.ssim.toFixed(3)}`));
}
