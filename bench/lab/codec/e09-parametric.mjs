// E09: non-grid parametric models, with UNQUANTISED colours/amplitudes (so these are upper bounds
// for each family): angled multi-stop gradients, base + K Gaussian blobs (matching pursuit),
// 2-colour palette + low-res mix map.
import { aggregate, fastScore, fitL1, fitLS, fmt, gridSet, kernel1d, labPlanarToRgb, l1Cost, loadCorpus, reconstruct } from "./lib.mjs";

const images = await loadCorpus();
const which = (process.argv[2] ?? "grad,blob,pal").split(",");

function builtFrom(spatial, chans, P) {
	// spatial: P-length images; chans: channel list for each (array of arrays)
	const Phi = [];
	const planes = [];
	spatial.forEach((img, i) => {
		for (const c of chans[i]) {
			const v = new Float64Array(3 * P);
			v.set(img, c * P);
			Phi.push(v);
			planes.push([c]);
		}
	});
	return { K: Phi.length, Phi, mean: null, P, planes };
}
const flat = (P) => new Float64Array(P).fill(1);
function scoreWith(img, make, coefs) {
	return fastScore(img, labPlanarToRgb(reconstruct(make(img.w32, img.h32), coefs)), labPlanarToRgb(reconstruct(make(img.w64, img.h64), coefs)));
}
const resid = (built, target, coefs) => {
	const r = reconstruct(built, coefs);
	for (let i = 0; i < r.length; i++) r[i] = target[i] - r[i];
	return l1Cost(r);
};

// ---- angled K-stop linear gradient (CSS linear-gradient geometry), evenly spaced stops
function gradSpatial(w, h, deg, K) {
	const th = (deg * Math.PI) / 180;
	const len = Math.abs(w * Math.sin(th)) + Math.abs(h * Math.cos(th));
	const ts = new Float64Array(w * h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const X = x + 0.5 - w / 2, Y = y + 0.5 - h / 2;
		ts[y * w + x] = Math.max(0, Math.min(1, 0.5 + (X * Math.sin(th) - Y * Math.cos(th)) / len));
	}
	const k = kernel1d("linc", K, ts);
	return k;
}
if (which.includes("grad")) {
	for (const [K, lumaOnly] of [[2, false], [3, false], [4, false], [6, false], [3, true], [4, true], [6, true], [8, true]]) {
		const res = aggregate(images.map((img) => {
			let best;
			for (let deg = 0; deg < 360; deg += 15) {
				const make = (w, h) => {
					const g = gradSpatial(w, h, deg, K);
					return lumaOnly ? builtFrom([...g, flat(w * h)], [...g.map(() => [0]), [1, 2]], w * h) : builtFrom(g, g.map(() => [0, 1, 2]), w * h);
				};
				const built = make(img.w32, img.h32);
				const coefs = fitLS(built, img.lab32);
				const c = resid(built, img.lab32, coefs);
				if (!best || c < best.c) best = { c, make, built };
			}
			return scoreWith(img, best.make, fitL1(best.built, img.lab32));
		}));
		const dof = lumaOnly ? K + 3 : 3 * K + 1;
		console.log(`gradient ${K} stops ${lumaOnly ? "L-only + flat ab" : "Lab"} + angle (${dof} DOF) | ${fmt(res)}`);
	}
}

// ---- base colour + K Gaussian blobs by matching pursuit (position 8x6 grid x 3 sizes)
function blobImg(w, h, cx, cy, sigma) {
	const img = new Float64Array(w * h);
	const long = Math.max(w, h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const dx = (x + 0.5) / long - cx * (w / long), dy = (y + 0.5) / long - cy * (h / long);
		img[y * w + x] = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
	}
	return img;
}
if (which.includes("blob")) {
	const cands = [];
	for (const sigma of [0.1, 0.17, 0.28]) for (let gy = 0; gy < 6; gy++) for (let gx = 0; gx < 8; gx++) cands.push({ cx: (gx + 0.5) / 8, cy: (gy + 0.5) / 6, sigma });
	for (const chroma of [false, true]) {
		for (const K of [1, 2, 3, 4, 6, 8]) {
			const res = aggregate(images.map((img) => {
				const chosen = [];
				const make = (w, h) => builtFrom([flat(w * h), ...chosen.map((c) => blobImg(w, h, c.cx, c.cy, c.sigma))], [[0, 1, 2], ...chosen.map(() => (chroma ? [0, 1, 2] : [0]))], w * h);
				for (let k = 0; k < K; k++) {
					let best;
					for (const c of cands) {
						if (chosen.includes(c)) continue;
						chosen.push(c);
						const built = make(img.w32, img.h32);
						const cost = resid(built, img.lab32, fitLS(built, img.lab32));
						chosen.pop();
						if (!best || cost < best.cost) best = { cost, c };
					}
					chosen.push(best.c);
				}
				return scoreWith(img, make, fitL1(make(img.w32, img.h32), img.lab32));
			}));
			const bitsEst = 10 + K * (7.2 + (chroma ? 9 : 3));
			console.log(`base + ${K} blobs (${chroma ? "Lab" : "L"} amplitude) ~${bitsEst.toFixed(0)}b at 3b/amplitude, 7.2b position+size | ${fmt(res)}`);
		}
	}
}

// ---- 2-colour palette + low-res mix map with n levels, bilinear
if (which.includes("pal")) {
	for (const [nx, ny, levels] of [[3, 2, 2], [4, 3, 2], [4, 3, 4], [6, 4, 2], [6, 4, 4], [8, 6, 2]]) {
		const res = aggregate(images.map((img) => {
			const set = gridSet(nx, ny, "lin");
			const nodes32 = set(img.w32, img.h32, img.portrait);
			const nodes64 = set(img.w64, img.h64, img.portrait);
			const n = nodes32.length;
			const P = img.w32 * img.h32;
			// init: map = normalised L of LS node values
			const lb = builtFrom(nodes32, nodes32.map(() => [0]), P);
			const lc = fitLS(lb, img.lab32);
			const lo = Math.min(...lc.slice(0, n)), hi = Math.max(...lc.slice(0, n));
			let m = Array.from({ length: n }, (_, i) => Math.round(((lc[i] - lo) / (hi - lo + 1e-9)) * (levels - 1)) / (levels - 1));
			const field = (nodes, PP) => {
				const f = new Float64Array(PP);
				for (let i = 0; i < n; i++) if (m[i]) for (let p = 0; p < PP; p++) f[p] += m[i] * nodes[i][p];
				return f;
			};
			const make = (nodes, PP) => {
				const f = field(nodes, PP);
				return builtFrom([f.map((v) => 1 - v), f], [[0, 1, 2], [0, 1, 2]], PP);
			};
			let coefs;
			for (let it = 0; it < 6; it++) {
				let built = make(nodes32, P);
				coefs = fitL1(built, img.lab32, 6);
				let cost = resid(built, img.lab32, coefs);
				let changed = false;
				for (let i = 0; i < n; i++) {
					const keep = m[i];
					let bestV = keep;
					for (let l = 0; l < levels; l++) {
						const v = l / (levels - 1);
						if (v === keep) continue;
						m[i] = v;
						const c = resid(make(nodes32, P), img.lab32, coefs);
						if (c < cost - 1e-9) { cost = c; bestV = v; }
					}
					m[i] = bestV;
					if (bestV !== keep) changed = true;
				}
				if (!changed) break;
			}
			coefs = fitL1(make(nodes32, P), img.lab32, 6);
			return fastScore(img, labPlanarToRgb(reconstruct(make(nodes32, P), coefs)), labPlanarToRgb(reconstruct(make(nodes64, img.w64 * img.h64), coefs)));
		}));
		const bits = nx * ny * Math.log2(levels);
		console.log(`palette 2 colours (unquantised) + ${nx}x${ny} map @${Math.log2(levels)}b (${bits}b map + ~20-24b colours) | ${fmt(res)}`);
	}
}
