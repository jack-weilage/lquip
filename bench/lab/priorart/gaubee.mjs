// Clean-room encoder for the Gaubee/lqip-blurhash protocol (the published TypeScript encoder is kept
// as reference text under web/gaubee_ts_reference and is NOT executed here).
//
// Protocol (from frontend/lqip.css and SKILL.md of the project):
//   --lqip: #RRGGBBAA   R = ca cb cc cd (2 bit each)   G = ce cf mode(2) colour-high(2)   B, A = colour
//   --lqipm: 0..3       rotation = mode % 2, scheme = floor(mode / 2)
//   scheme 0 "Paper single": one Oklab colour, L6 a6 b6 (18 bit)
//   scheme 1 "Dual-A9":      two Oklab colours, L3 a3 b3 each, base = linear-gradient(in oklab) A -> B
//                            (top -> bottom when rotation = 0, left -> right when rotation = 1)
// Encoding here is analysis-by-synthesis: coordinate descent on mean Oklab error against the image,
// using the affine forward model in lib.mjs.
import { applyTransfer, cellGrey, fitCells, meanDeltaE, oklabToSrgb, paperMasks, paperTransfer } from "./lib.mjs";

const singleLab = ([l, a, b]) => [(l / 63) * 0.6 + 0.2, (a / 64) * 0.7 - 0.35, ((b + 1) / 64) * 0.7 - 0.35];
const a9Lab = ([l, a, b]) => [(l / 7) * 0.6 + 0.2, (a / 8) * 0.7 - 0.35, ((b + 1) / 8) * 0.7 - 0.35];
const hex2 = (v) => v.toString(16).padStart(2, "0");

function pack(cells, mode, high2, blue, alpha) {
	const r = (cells[0] << 6) | (cells[1] << 4) | (cells[2] << 2) | cells[3];
	const g = (cells[4] << 6) | (cells[5] << 4) | (mode << 2) | high2;
	return `#${hex2(r)}${hex2(g)}${hex2(blue)}${hex2(alpha)}`;
}

function baseField(target, rotated, labA, labB) {
	const { width, height } = target;
	const out = new Float64Array(width * height * 3);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const t = rotated ? (x + 0.5) / width : (y + 0.5) / height;
			out.set(oklabToSrgb(labA[0] + (labB[0] - labA[0]) * t, labA[1] + (labB[1] - labA[1]) * t, labA[2] + (labB[2] - labA[2]) * t), (y * width + x) * 3);
		}
	}
	return out;
}

/** Generic alternating minimisation: `params` are integer arrays with per-entry ranges. */
function descend(target, masks, params, ranges, makeBase, cellsStart) {
	const count = target.width * target.height;
	let { cells, score } = fitCells(target, masks, makeBase(params), cellsStart);
	const scratch = new Float64Array(count * 3);
	for (let round = 0; round < 8; round++) {
		let improved = false;
		const transfer = paperTransfer(cells.map(cellGrey), masks, count);
		for (let p = 0; p < params.length; p++) {
			const original = params[p];
			let bestValue = original;
			for (let v = 0; v < ranges[p]; v++) {
				if (v === original) continue;
				params[p] = v;
				const s = meanDeltaE(applyTransfer(transfer, makeBase(params), count, scratch), target);
				if (s < score - 1e-9) {
					score = s;
					bestValue = v;
				}
			}
			params[p] = bestValue;
			if (bestValue !== original) improved = true;
		}
		const refit = fitCells(target, masks, makeBase(params), cells);
		if (refit.score < score - 1e-9) {
			score = refit.score;
			cells = refit.cells;
			improved = true;
		}
		if (!improved) break;
	}
	return { cells, params: [...params], score };
}

function meanLab(target, from = 0, to = 1, rotated = false) {
	const sum = [0, 0, 0];
	let n = 0;
	for (let y = 0; y < target.height; y++) {
		for (let x = 0; x < target.width; x++) {
			const t = rotated ? (x + 0.5) / target.width : (y + 0.5) / target.height;
			if (t < from || t > to) continue;
			for (let c = 0; c < 3; c++) sum[c] += target.lab[(y * target.width + x) * 3 + c];
			n++;
		}
	}
	return sum.map((v) => v / n);
}
const clampInt = (v, max) => Math.max(0, Math.min(max, Math.round(v)));

export function encodeSingle(target, rotated) {
	const masks = paperMasks(target.width, target.height, rotated);
	const mean = meanLab(target);
	// Seeds: the image mean, plus the best point of the coarse Rada 4x8x8 sub-codebook (which is a
	// subset of L6 a6 b6), so this can never do worse than the 20-bit format with the same cells.
	const seeds = [[clampInt(((mean[0] - 0.2) / 0.6) * 63, 63), clampInt(((mean[1] + 0.35) / 0.7) * 64, 63), clampInt(((mean[2] + 0.35) / 0.7) * 64 - 1, 63)]];
	let coarse = null;
	for (let ll = 0; ll < 4; ll++) {
		for (let aaa = 0; aaa < 8; aaa++) {
			for (let bbb = 0; bbb < 8; bbb++) {
				const p = [ll * 21, aaa * 8, bbb * 8 + 7];
				const fit = fitCells(target, masks, oklabToSrgb(...singleLab(p)));
				if (!coarse || fit.score < coarse.score) coarse = { ...fit, p };
			}
		}
	}
	let best = null;
	for (const [start, cells] of [[seeds[0], undefined], [coarse.p, coarse.cells]]) {
		const fit = descend(target, masks, [...start], [64, 64, 64], (p) => oklabToSrgb(...singleLab(p)), cells);
		if (!best || fit.score < best.score) best = fit;
	}
	const fit = best;
	const code = (fit.params[0] << 12) | (fit.params[1] << 6) | fit.params[2];
	const mode = rotated ? 1 : 0;
	return { score: fit.score, lqip: pack(fit.cells, mode, code >> 16, (code >> 8) & 255, code & 255), lqipm: mode };
}

export function encodeDual(target, rotated) {
	const masks = paperMasks(target.width, target.height, rotated);
	const q = (lab) => [clampInt(((lab[0] - 0.2) / 0.6) * 7, 7), clampInt(((lab[1] + 0.35) / 0.7) * 8, 7), clampInt(((lab[2] + 0.35) / 0.7) * 8 - 1, 7)];
	const starts = [
		[...q(meanLab(target, 0, 0.5, rotated)), ...q(meanLab(target, 0.5, 1, rotated))],
		[...q(meanLab(target)), ...q(meanLab(target))],
	];
	let best = null;
	for (const start of starts) {
		const fit = descend(target, masks, start, [8, 8, 8, 8, 8, 8], (p) => baseField(target, rotated, a9Lab(p.slice(0, 3)), a9Lab(p.slice(3))));
		if (!best || fit.score < best.score) best = fit;
	}
	const codeA = (best.params[0] << 6) | (best.params[1] << 3) | best.params[2];
	const codeB = (best.params[3] << 6) | (best.params[4] << 3) | best.params[5];
	const mode = rotated ? 3 : 2;
	return { score: best.score, lqip: pack(best.cells, mode, ((codeA >> 8) << 1) | (codeB >> 8), codeA & 255, codeB & 255), lqipm: mode };
}

export function encodeAuto(target) {
	return [encodeSingle(target, false), encodeSingle(target, true), encodeDual(target, false), encodeDual(target, true)].reduce((a, b) => (b.score < a.score ? b : a));
}
