// Prototype that combines three lessons from the prior-art survey:
//   1. img2gradient: plain two-stop radial blobs, normal alpha-over, reach bicubic-oracle quality IF
//      the blob colours are solved against the composite (linear least squares) instead of sampled.
//   2. Rada / ThumbHash / the luma-chroma oracle: spend bits on lightness resolution, almost none on
//      chroma (L at 6x4 + ONE chroma pair beats full colour at 4x3).
//   3. Chromium decodes 53-bit integers exactly from an unregistered custom property, so the payload
//      is a few plain integers: no hex/relative-colour tricks needed.
//
// Payload: integers --a, --b, ... of `wordBits` bits each. Fields, in order:
//   rot(1)  baseL(lumaBits)  chroma corners (2 x chromaBits each; 1 or 4 corners)  luma cells (lumaBits each)
// Decoder: every cell k is `radial-gradient(RX RY at X Y, oklab(L_k a_k b_k), transparent)` where a_k, b_k
// are bilinear blends (in calc) of the chroma corners at the cell centre. rot swaps the grid to
// rows x cols for portrait images.
import { loadTarget, oklabToSrgb, srgbToOklab } from "./lib.mjs";

const L_MIN = 0.06;
const L_SPAN = 0.92;
const C_MAX = 0.32;
const C_POW = 1.5;

export function makeLumaGrid({ cols, rows, lumaBits = 3, chroma = 1, chromaBits = 4, overlap = 1.7, wordBits = 48, names = ["a", "b", "c", "d", "e", "f"], carrier = "style" }) {
	const n = cols * rows;
	const lumaLevels = 2 ** lumaBits;
	const chromaLevels = 2 ** chromaBits;
	const chromaMid = chromaLevels / 2;
	const lumaOf = (q) => L_MIN + (q / (lumaLevels - 1)) * L_SPAN;
	const chromaOf = (q) => Math.sign(q - chromaMid) * (Math.abs(q - chromaMid) / chromaMid) ** C_POW * C_MAX;

	// ---- field layout -------------------------------------------------------------------------
	const fields = [{ name: "rot", bits: 1 }, { name: "base", bits: lumaBits }];
	const corners = chroma === 1 ? ["m"] : ["00", "10", "01", "11"];
	for (const c of corners) fields.push({ name: `a${c}`, bits: chromaBits }, { name: `b${c}`, bits: chromaBits });
	for (let k = 0; k < n; k++) fields.push({ name: `l${k}`, bits: lumaBits });
	let word = 0;
	let offset = 0;
	for (const field of fields) {
		if (offset + field.bits > wordBits) {
			word++;
			offset = 0;
		}
		field.word = word;
		field.offset = offset;
		offset += field.bits;
	}
	const words = word + 1;
	const totalBits = fields.reduce((s, f) => s + f.bits, 0);
	const fieldByName = Object.fromEntries(fields.map((f) => [f.name, f]));

	// ---- geometry -----------------------------------------------------------------------------
	// Cell k = (col, row) of the landscape grid. rot = 1 transposes it.
	const geometry = (rot) => {
		const centres = [];
		for (let k = 0; k < n; k++) {
			const col = k % cols;
			const row = Math.floor(k / cols);
			centres.push(rot ? [(row + 0.5) / rows, (col + 0.5) / cols] : [(col + 0.5) / cols, (row + 0.5) / rows]);
		}
		return { centres, rx: rot ? overlap / rows : overlap / cols, ry: rot ? overlap / cols : overlap / rows };
	};

	// ---- decoder CSS --------------------------------------------------------------------------
	const num = (v) => `${+v.toFixed(4)}`;
	const extract = (f) => (f.offset === 0 ? `mod(var(--${names[f.word]}),${2 ** f.bits})` : `mod(round(down,var(--${names[f.word]})/${2 ** f.offset}),${2 ** f.bits})`);
	const lumaCss = (f) => `calc(${num(L_MIN)} + ${extract(f)}*${num(L_SPAN / (lumaLevels - 1))})`;
	const chromaCss = (f) => `calc(sign(${extract(f)} - ${chromaMid})*pow(abs(${extract(f)} - ${chromaMid})/${chromaMid},${C_POW})*${C_MAX})`;
	const lines = [];
	lines.push(`--q:${extract(fieldByName.rot)};`);
	for (const c of corners) {
		lines.push(`--A${c}:${chromaCss(fieldByName[`a${c}`])};`);
		lines.push(`--B${c}:${chromaCss(fieldByName[`b${c}`])};`);
	}
	const g0 = geometry(0);
	const g1 = geometry(1);
	const mix = (v0, v1, unit = "") => (Math.abs(v0 - v1) < 1e-9 ? `${num(v0)}${unit}` : `calc(${num(v0)}${unit} + var(--q)*${num(v1 - v0)}${unit})`);
	lines.push(`--rx:${mix(g0.rx * 100, g1.rx * 100, "%")};--ry:${mix(g0.ry * 100, g1.ry * 100, "%")};`);
	const chromaAt = (axis, u, v) =>
		chroma === 1
			? `var(--${axis}m)`
			: `calc((1 - ${u})*(1 - ${v})*var(--${axis}00) + ${u}*(1 - ${v})*var(--${axis}10) + (1 - ${u})*${v}*var(--${axis}01) + ${u}*${v}*var(--${axis}11))`;
	const layers = [];
	for (let k = 0; k < n; k++) {
		const u = mix(g0.centres[k][0], g1.centres[k][0]);
		const v = mix(g0.centres[k][1], g1.centres[k][1]);
		const x = mix(g0.centres[k][0] * 100, g1.centres[k][0] * 100, "%");
		const y = mix(g0.centres[k][1] * 100, g1.centres[k][1] * 100, "%");
		lines.push(`--c${k}:oklab(${lumaCss(fieldByName[`l${k}`])} ${chromaAt("A", u, v)} ${chromaAt("B", u, v)});`);
		layers.push(`radial-gradient(var(--rx) var(--ry) at ${x} ${y},var(--c${k}),transparent)`);
	}
	const baseCss = `oklab(${lumaCss(fieldByName.base)} ${chromaAt("A", "0.5", "0.5")} ${chromaAt("B", "0.5", "0.5")})`;
	// carrier "style": style="--a:123;--b:456".  carrier "attr": bare attributes a="123" b="456",
	// pulled in losslessly as raw tokens with attr(a type(*)) (verified exact to 53 bits in Chromium).
	const head = carrier === "attr" ? `[${names[0]}]{${names.slice(0, words).map((w) => `--${w}:attr(${w} type(*));`).join("")}` : `[style*="--${names[0]}:"]{`;
	const css = `${head}${lines.join("")}background:${layers.join(",")},${baseCss}}`;

	// ---- encoder ------------------------------------------------------------------------------
	function weightsFor(target, rot) {
		const { width, height } = target;
		const { centres, rx, ry } = geometry(rot);
		const count = width * height;
		const weights = Array.from({ length: n + 1 }, () => new Float64Array(count));
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const i = y * width + x;
				let through = 1;
				for (let k = 0; k < n; k++) {
					const d = Math.hypot(((x + 0.5) / width - centres[k][0]) / rx, ((y + 0.5) / height - centres[k][1]) / ry);
					const alpha = Math.max(0, 1 - d);
					weights[k][i] = through * alpha;
					through *= 1 - alpha;
				}
				weights[n][i] = through;
			}
		}
		return { weights, centres: [...centres, [0.5, 0.5]] };
	}

	function solveLinear(target, weights) {
		// Projected Gauss-Seidel on sRGB colours (the composite is linear in them).
		const count = target.width * target.height;
		const colours = weights.map(() => [0.5, 0.5, 0.5]);
		const norms = weights.map((w) => w.reduce((s, v) => s + v * v, 0));
		const residual = new Float64Array(count * 3);
		for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) residual[i * 3 + c] = 0.5 - target.rgb[i * 3 + c];
		for (let it = 0; it < 80; it++) {
			for (let k = 0; k < weights.length; k++) {
				if (norms[k] < 1e-9) continue;
				for (let c = 0; c < 3; c++) {
					let grad = 0;
					for (let i = 0; i < count; i++) grad += weights[k][i] * residual[i * 3 + c];
					const next = Math.min(1, Math.max(0, colours[k][c] - grad / norms[k]));
					const delta = next - colours[k][c];
					if (delta !== 0) {
						for (let i = 0; i < count; i++) residual[i * 3 + c] += weights[k][i] * delta;
						colours[k][c] = next;
					}
				}
			}
		}
		return colours;
	}

	const nearest = (value, levels, decode) => {
		let best = 0;
		for (let q = 1; q < levels; q++) if (Math.abs(decode(q) - value) < Math.abs(decode(best) - value)) best = q;
		return best;
	};

	async function encode(imagePath, { sharp }) {
		const target = await loadTarget(imagePath, sharp, 32);
		const rot = target.height > target.width ? 1 : 0;
		const { weights, centres } = weightsFor(target, rot);
		const count = target.width * target.height;
		const labs = solveLinear(target, weights).map((c) => srgbToOklab(...c));

		// Chroma model: constant, or bilinear over the element.
		const basis = (u, v) => (chroma === 1 ? [1] : [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v]);
		const cellBasis = centres.map(([u, v]) => basis(u, v));
		const importance = weights.map((w) => w.reduce((s, v) => s + v, 0));
		const chromaQ = [[], []]; // [axis][corner]
		for (let axis = 0; axis < 2; axis++) {
			// Weighted least squares by a few Gauss-Seidel sweeps (tiny system).
			const coef = new Array(corners.length).fill(0);
			for (let it = 0; it < 200; it++) {
				for (let j = 0; j < coef.length; j++) {
					let numer = 0;
					let denom = 1e-9;
					for (let k = 0; k <= n; k++) {
						let rest = 0;
						for (let m = 0; m < coef.length; m++) if (m !== j) rest += cellBasis[k][m] * coef[m];
						numer += importance[k] * cellBasis[k][j] * (labs[k][axis + 1] - rest);
						denom += importance[k] * cellBasis[k][j] ** 2;
					}
					coef[j] = numer / denom;
				}
			}
			chromaQ[axis] = coef.map((v) => nearest(v, chromaLevels, chromaOf));
		}
		const lumaQ = labs.map((lab) => nearest(lab[0], lumaLevels, lumaOf));

		// Analysis by synthesis on the quantised parameters (mean Oklab error of the composite).
		const colourOf = (k) => {
			let a = 0;
			let b = 0;
			for (let j = 0; j < corners.length; j++) {
				a += cellBasis[k][j] * chromaOf(chromaQ[0][j]);
				b += cellBasis[k][j] * chromaOf(chromaQ[1][j]);
			}
			return oklabToSrgb(lumaOf(lumaQ[k]), a, b);
		};
		const render = () => {
			const out = new Float64Array(count * 3);
			for (let k = 0; k <= n; k++) {
				const c = colourOf(k);
				const w = weights[k];
				for (let i = 0; i < count; i++) {
					out[i * 3] += w[i] * c[0];
					out[i * 3 + 1] += w[i] * c[1];
					out[i * 3 + 2] += w[i] * c[2];
				}
			}
			return out;
		};
		const error = (out) => {
			let sum = 0;
			for (let i = 0; i < count; i++) {
				const p = srgbToOklab(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]);
				sum += Math.hypot(p[0] - target.lab[i * 3], p[1] - target.lab[i * 3 + 1], p[2] - target.lab[i * 3 + 2]);
			}
			return sum / count;
		};
		let best = error(render());
		for (let sweep = 0; sweep < 6; sweep++) {
			let changed = false;
			const tryParam = (array, index, levels, span) => {
				const original = array[index];
				let keep = original;
				for (let q = Math.max(0, original - span); q <= Math.min(levels - 1, original + span); q++) {
					if (q === original) continue;
					array[index] = q;
					const e = error(render());
					if (e < best - 1e-9) {
						best = e;
						keep = q;
					}
				}
				array[index] = keep;
				if (keep !== original) changed = true;
			};
			for (let k = 0; k <= n; k++) tryParam(lumaQ, k, lumaLevels, 2);
			for (let axis = 0; axis < 2; axis++) for (let j = 0; j < corners.length; j++) tryParam(chromaQ[axis], j, chromaLevels, 2);
			if (!changed) break;
		}

		// Pack.
		const values = { rot, base: lumaQ[n] };
		corners.forEach((c, j) => {
			values[`a${c}`] = chromaQ[0][j];
			values[`b${c}`] = chromaQ[1][j];
		});
		for (let k = 0; k < n; k++) values[`l${k}`] = lumaQ[k];
		const ints = new Array(words).fill(0n);
		for (const f of fields) ints[f.word] |= BigInt(values[f.name]) << BigInt(f.offset);
		if (carrier === "attr") return { attrs: Object.fromEntries(ints.map((v, i) => [names[i], String(v)])) };
		return { style: ints.map((v, i) => `--${names[i]}:${v}`).join(";") };
	}

	return { css, encode, bits: totalBits, words };
}
