// Check 2: what paints for malformed / unusual payloads?
//   bun malformed.mjs   -> out-malformed.json, malformed-<method>.png (contact sheets)
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { chromium, GIF } from "./lib.mjs";
import { all } from "./methods.mjs";

const W = 96;
const H = 64;
const CELL = 104;
const COLS = 12;
const esc = (s) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

function cases(m) {
	const good = m.kind === "enc20" ? "123456" : String(m.total / 3n + 12345n);
	const max = m.kind === "enc20" ? "524287" : String(m.total - 1n);
	const c = [
		["valid reference", good],
		["valid all-max", max],
		["(attribute absent)", null],
		["empty", ""],
		["one space", " "],
		["zero", "0"],
		["leading zeros", `000${good}`],
		["leading +", `+${good}`],
		["spaces around", `  ${good}  `],
		["tab/newline around", `\t${good}\n`],
		["negative small", "-1"],
		["negative", `-${good}`],
		["exponent 1e5", "1e5"],
		["exponent 1e15", "1e15"],
		["exponent 1E15", "1E15"],
		["exponent 1.5e3", "1.5e3"],
		["decimal point .7", `${good}.7`],
		["decimal .5", ".5"],
		["trailing dot", `${good}.`],
		["two numbers", "12 34"],
		["comma list", "12,34"],
		["text abc", "abc"],
		["text red", "red"],
		["text NaN", "NaN"],
		["text infinity", "infinity"],
		["hex 0x1F", "0x1F"],
		["hash #123456", "#123456"],
		["fullwidth digits", "１２３４５"],
		["underscore 1_000", "1_000"],
		["unit 123px", "123px"],
		["percent 50%", "50%"],
		["calc(100 + 23)", "calc(100 + 23)"],
		["var(--nope)", "var(--nope)"],
		["semicolon 1;2", "1;2"],
		["close paren 1)", "1)"],
		["cap (first out of range)", m.kind === "enc20" ? "524288" : String(m.total)],
		["cap + 1", m.kind === "enc20" ? "524289" : String(m.total + 1n)],
		["below min", m.kind === "enc20" ? "-524289" : "-2"],
		["2^53", "9007199254740992"],
		["2^53 + 1", "9007199254740993"],
		["17 digits", "12345678901234567"],
		["20 digits", "12345678901234567890"],
		["40 digits", "9".repeat(40)],
		["400 digits", "9".repeat(400)],
		["1e400", "1e400"],
		["-1e400", "-1e400"],
		["1e-400", "1e-400"],
		["short: 5", "5"],
		["short: 12", "12"],
		["short: 123", "123"],
		["short: 1234", "1234"],
	];
	return c;
}

const browser = await chromium.launch();
const out = {};
for (const m of await all()) {
	const cs = cases(m);
	const rows = Math.ceil(cs.length / COLS);
	const page = await browser.newPage({ viewport: { width: COLS * CELL, height: rows * CELL }, deviceScaleFactor: 1 });
	const errors = [];
	page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
	const html = cs.map(([, v], i) => {
		const pos = `position:absolute;left:${(i % COLS) * CELL}px;top:${Math.floor(i / COLS) * CELL}px;width:${W}px;height:${H}px`;
		if (m.carrier === "attr") return `<img ${v == null ? "" : `l="${esc(v)}"`} style="${pos}" src="${GIF}">`;
		return `<img style="${v == null ? "" : `--lqip:${esc(v)};`}${pos}" src="${GIF}">`;
	}).join("");
	// magenta page: anything that is not painted shows as rgb(255,0,255)
	await page.setContent(`<!doctype html><style>html,body{margin:0;background:#f0f}</style><style>${m.css}</style>${html}`);
	const info = await page.evaluate(() => [...document.images].map((el) => { const s = getComputedStyle(el); return { img: s.backgroundImage.slice(0, 60), color: s.backgroundColor, match: el.matches("[l],[style*='--lqip:']") }; }));
	const png = await page.screenshot({ type: "png" });
	writeFileSync(new URL(`./malformed-${m.id}.png`, import.meta.url), png);
	const shot = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
	await page.close();
	const px = (i, x, y) => { const o = ((Math.floor(i / COLS) * CELL + y) * shot.info.width + (i % COLS) * CELL + x) * 3; return [shot.data[o], shot.data[o + 1], shot.data[o + 2]]; };
	const grab = (i) => { const a = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a.set(px(i, x, y), (y * W + x) * 3); return a; };
	const ref = grab(0);
	const res = [];
	cs.forEach(([label, v], i) => {
		const a = grab(i);
		const lo = [255, 255, 255];
		const hi = [0, 0, 0];
		let magenta = 0;
		let diffRef = 0;
		for (let p = 0; p < W * H; p++) {
			for (let c = 0; c < 3; c++) { const q = a[p * 3 + c]; if (q < lo[c]) lo[c] = q; if (q > hi[c]) hi[c] = q; diffRef += Math.abs(q - ref[p * 3 + c]); }
			if (a[p * 3] === 255 && a[p * 3 + 1] === 0 && a[p * 3 + 2] === 255) magenta++;
		}
		const range = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
		let paints;
		if (magenta === W * H) paints = "NOTHING";
		else if (range <= 1) paints = `FLAT rgb(${a[0]},${a[1]},${a[2]})`;
		else paints = `PICTURE (channel range ${range}${magenta ? `, ${magenta} unpainted px` : ""})`;
		// model comparison for payloads that are plain non-negative integers below 2^53
		let model = "";
		const asInt = v != null && /^\s*[+-]?\d+\s*$/.test(v) ? BigInt(v.trim()) : null;
		const okRange = asInt != null && (m.kind === "enc20" ? asInt >= -524288n && asInt <= 524287n : asInt >= 0n && asInt < m.total);
		if (okRange) {
			const r = m.render(Number(asInt), W, H);
			let s = 0;
			let mx = 0;
			for (let k = 0; k < a.length; k++) { const d = Math.abs(a[k] - Math.min(255, Math.max(0, r[k] * 255))); s += d; if (d > mx) mx = d; }
			model = `model diff mean ${(s / a.length).toFixed(2)} max ${mx.toFixed(1)}`;
		}
		res.push({ label, value: v == null ? null : v.length > 44 ? `${v.slice(0, 20)}…(${v.length} chars)` : v, paints, sameAsReference: i > 0 && diffRef / (W * H * 3) < 0.01, meanDiffToReference: +(diffRef / (W * H * 3)).toFixed(2), model, bgImage: info[i].img, bgColor: info[i].color });
	});
	out[m.id] = { errors, res };
	console.log(`\n${m.id}${errors.length ? ` console errors: ${errors.slice(0, 2)}` : ""}`);
	for (const r of res) console.log(`  ${r.label.padEnd(26)} ${JSON.stringify(r.value ?? "(absent)").padEnd(48)} ${r.paints.padEnd(42)} ${r.sameAsReference ? "= reference " : ""}${r.model}`);
}
await browser.close();
writeFileSync(new URL("./out-malformed.json", import.meta.url), JSON.stringify(out, null, 1));
