// Paired A/B inside ONE renderer process: every variant is a <style> element; a round enables one variant, forces a
// full style recalc of 400 unique placeholders (offsetHeight) and times it with performance.now(); order rotates.
// bun opt/ab.mjs [rounds=12] [variants...]
import { chromium, loadMethod, payloadList, GIF, baseCss, median } from "../lib.mjs";
import { variants } from "./variants.mjs";
const rounds = +(process.argv[2] ?? 12);
const names = process.argv.length > 3 ? process.argv.slice(3) : ["orig", "v1", "v2", "v3", "v4"];
const N = 400;
const m = await loadMethod("lab-tclow-dct-d10");
const cells = payloadList(m, N).map((p) => `<img class=w ${p} src="${GIF}" width=3 height=2>`).join("");
const browser = await chromium.launch();
const all = {};
for (let proc = 0; proc < 3; proc++) {
	const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
	await page.setContent(`<!doctype html><style>${baseCss({ cols: 5 })}</style>${names.map((k) => `<style id="s-${k}" media="not all">${variants[k]}</style>`).join("")}<div class=g>${cells}</div>`);
	const res = await page.evaluate(({ names, rounds }) => {
		const out = Object.fromEntries(names.map((k) => [k, []]));
		const sheets = Object.fromEntries(names.map((k) => [k, document.getElementById(`s-${k}`)]));
		document.body.offsetHeight;
		for (let r = 0; r < rounds; r++) {
			for (let i = 0; i < names.length; i++) {
				const k = names[(i + r) % names.length];
				for (const s of Object.values(sheets)) s.media = "not all";
				document.body.offsetHeight; // back to "no decoder"
				const t0 = performance.now();
				sheets[k].media = "all";
				document.body.offsetHeight;
				out[k].push(performance.now() - t0);
			}
		}
		return out;
	}, { names, rounds });
	for (const k of names) (all[k] ??= []).push(...res[k].slice(names.length > 1 ? 1 : 0));
	await page.close();
}
const base = { med: median(all[names[0]]), min: Math.min(...all[names[0]]) };
for (const k of names) {
	const v = all[k].sort((a, b) => a - b);
	console.log(`${k.padEnd(5)} recalc of ${N}: median ${(median(v) * 1000 / N).toFixed(0).padStart(5)} µs/el  min ${(v[0] * 1000 / N).toFixed(0).padStart(5)}  max ${(v[v.length - 1] * 1000 / N).toFixed(0).padStart(5)}  (n=${v.length})  vs ${names[0]}: median x${(base.med / median(v)).toFixed(2)}, min x${(base.min / v[0]).toFixed(2)}`);
}
await browser.close();
