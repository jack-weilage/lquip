// How the new encoder behaves on the cases src/index.test.ts asserts on (flat colours, transparency),
// next to the shipped encoder, with the model error of both (mean Oklab dE x100 on a 48x32 render).
// Usage: bun bench/lab/enc20/port-check.mjs
import sharp from "sharp";
import { generateLQIP } from "../../../src/index.ts";
import { encodeLQIP } from "./encoder.mjs";
import { render, srgbToOklab, unpack } from "./model.mjs";

async function small(input) {
	const { data, info } = await sharp(input, { autoOrient: true }).resize({ width: 64, height: 64, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	return { data, ...info };
}
async function modelError(input, value) {
	const [w, h] = [48, 32];
	const t = await sharp(input).flatten({ background: "#808080" }).removeAlpha().resize({ width: w, height: h, fit: "fill" }).raw().toBuffer();
	const alpha = await sharp(input).ensureAlpha().extractChannel(3).resize({ width: w, height: h, fit: "fill" }).raw().toBuffer();
	const out = render(value, w, h);
	let sum = 0, n = 0;
	for (let i = 0; i < w * h; i++) {
		if (alpha[i] < 128) continue;
		const p = srgbToOklab(t[i * 3] / 255, t[i * 3 + 1] / 255, t[i * 3 + 2] / 255);
		const q = srgbToOklab(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]);
		sum += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
		n++;
	}
	return n ? (sum / n) * 100 : 0;
}
const solid = (r, g, b, alpha = 1) => sharp({ create: { width: 300, height: 200, channels: 4, background: { r, g, b, alpha } } }).png().toBuffer();
const cases = {
	"solid #808080": await solid(128, 128, 128),
	"solid #141414": await solid(20, 20, 20),
	"solid #f0f0f0": await solid(240, 240, 240),
	"solid rgb(200,50,40)": await solid(200, 50, 40),
	"solid rgb(110,170,230)": await solid(110, 170, 230),
	"solid rgb(40,160,60)": await solid(40, 160, 60),
	"solid rgb(230,210,50)": await solid(230, 210, 50),
	"left half white, right half black": await sharp({ create: { width: 300, height: 200, channels: 3, background: "#000" } }).composite([{ input: await sharp({ create: { width: 150, height: 200, channels: 3, background: "#fff" } }).png().toBuffer(), left: 0, top: 0 }]).png().toBuffer(),
	"red disc on transparent": Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><circle cx="150" cy="100" r="80" fill="rgb(200,50,40)"/></svg>`),
	"fully transparent": await solid(0, 0, 0, 0),
	"2x1 image": await sharp({ create: { width: 2, height: 1, channels: 3, background: "#369" } }).png().toBuffer(),
};
const show = (v) => { const u = unpack(v); return `cells ${u.cells.join("")} L${u.ll} a${u.aaa} b${u.bbb}`; };
for (const [name, input] of Object.entries(cases)) {
	const old = await generateLQIP(input);
	const s = await small(input);
	const neu = encodeLQIP(s.data, s.width, s.height, s.channels);
	console.log(`${name.padEnd(34)} shipped ${show(old)} dE ${(await modelError(input, old)).toFixed(1).padStart(5)} | new ${show(neu)} dE ${(await modelError(input, neu)).toFixed(1).padStart(5)}`);
}
