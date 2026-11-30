// E08: vector quantisation with a fixed codebook held in the decoder: residual VQ over the leading
// PCA coefficients. Compared with scalar Lloyd-Max at equal bits (both L2-encoded, same chroma weight),
// then with L1 refinement in the image domain.
import { aggregate, fmt, l1Cost, loadCorpus, loadTrain, reconstruct, scoreCoefs, fitLS } from "./lib.mjs";
import { buildCodec, evalCodec, modelFor, pool, projectTrain, trainDct } from "./rd.mjs";

const images = await loadCorpus();
const rows = await trainDct();
const kind = "pca";
const cw = 2;

function rng(seed) {
	let s = seed >>> 0;
	return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
function kmeans(data, k, dim, seed = 1, iters = 40) {
	const rand = rng(seed);
	const cent = [Float64Array.from(data[Math.floor(rand() * data.length)])];
	const d2 = new Float64Array(data.length).fill(Infinity);
	while (cent.length < k) {
		const c = cent[cent.length - 1];
		let tot = 0;
		for (let i = 0; i < data.length; i++) {
			let s = 0;
			for (let j = 0; j < dim; j++) s += (data[i][j] - c[j]) ** 2;
			if (s < d2[i]) d2[i] = s;
			tot += d2[i];
		}
		let r = rand() * tot;
		let pick = 0;
		for (let i = 0; i < data.length; i++) {
			r -= d2[i];
			if (r <= 0) { pick = i; break; }
		}
		cent.push(Float64Array.from(data[pick]));
	}
	const assign = new Int32Array(data.length);
	for (let it = 0; it < iters; it++) {
		for (let i = 0; i < data.length; i++) {
			let bd = Infinity;
			for (let c = 0; c < k; c++) {
				let s = 0;
				for (let j = 0; j < dim; j++) s += (data[i][j] - cent[c][j]) ** 2;
				if (s < bd) { bd = s; assign[i] = c; }
			}
		}
		const sum = cent.map(() => new Float64Array(dim));
		const cnt = new Int32Array(k);
		for (let i = 0; i < data.length; i++) {
			cnt[assign[i]]++;
			for (let j = 0; j < dim; j++) sum[assign[i]][j] += data[i][j];
		}
		for (let c = 0; c < k; c++) if (cnt[c]) for (let j = 0; j < dim; j++) cent[c][j] = sum[c][j] / cnt[c];
	}
	return cent;
}
function trainRvq(data, dim, stageBits) {
	let resid = data.map((v) => Float64Array.from(v));
	const books = [];
	for (const b of stageBits) {
		const cent = kmeans(resid, 1 << b, dim, 7 + books.length);
		books.push(cent);
		resid = resid.map((v) => {
			let bd = Infinity, bi = 0;
			for (let c = 0; c < cent.length; c++) {
				let s = 0;
				for (let j = 0; j < dim; j++) s += (v[j] - cent[c][j]) ** 2;
				if (s < bd) { bd = s; bi = c; }
			}
			return v.map((x, j) => x - cent[bi][j]);
		});
	}
	// a few rounds of joint codebook refinement: re-encode with coordinate descent, re-estimate each book
	for (let round = 0; round < 6; round++) {
		const idx = data.map((v) => encodeRvq(v, books, dim));
		for (let s = 0; s < books.length; s++) {
			const sum = books[s].map(() => new Float64Array(dim));
			const cnt = new Int32Array(books[s].length);
			data.forEach((v, i) => {
				cnt[idx[i][s]]++;
				for (let j = 0; j < dim; j++) {
					let other = 0;
					for (let t = 0; t < books.length; t++) if (t !== s) other += books[t][idx[i][t]][j];
					sum[idx[i][s]][j] += v[j] - other;
				}
			});
			books[s].forEach((c, ci) => {
				if (cnt[ci]) for (let j = 0; j < dim; j++) c[j] = sum[ci][j] / cnt[ci];
			});
		}
	}
	return books;
}
/** Greedy + coordinate descent over stage indices (L2 in coefficient space). */
function encodeRvq(v, books, dim) {
	const idx = new Int32Array(books.length);
	const r = Float64Array.from(v);
	const pick = (s) => {
		let bd = Infinity, bi = 0;
		for (let c = 0; c < books[s].length; c++) {
			let d = 0;
			for (let j = 0; j < dim; j++) d += (r[j] - books[s][c][j]) ** 2;
			if (d < bd) { bd = d; bi = c; }
		}
		return bi;
	};
	for (let s = 0; s < books.length; s++) {
		idx[s] = pick(s);
		for (let j = 0; j < dim; j++) r[j] -= books[s][idx[s]][j];
	}
	for (let sweep = 0; sweep < 4; sweep++) {
		let changed = false;
		for (let s = 0; s < books.length; s++) {
			for (let j = 0; j < dim; j++) r[j] += books[s][idx[s]][j];
			const ni = pick(s);
			if (ni !== idx[s]) changed = true;
			idx[s] = ni;
			for (let j = 0; j < dim; j++) r[j] -= books[s][ni][j];
		}
		if (!changed) break;
	}
	return idx;
}
const decode = (idx, books, dim) => {
	const v = new Float64Array(dim);
	idx.forEach((i, s) => {
		for (let j = 0; j < dim; j++) v[j] += books[s][i][j];
	});
	return v;
};

const configs = (process.argv[2] ?? "20:5,5,5,5 20:4,4,4,4,4 20:7,7,6 20:10,10 32:4,4,4,4,4,4,4,4 32:6,6,5,5,5,5 32:8,8,8,8 48:6,6,6,6,6,6,6,6 48:4x12").split(" ");
const dimFor = { 20: 24, 32: 30, 48: 40 };
for (const cfg of configs) {
	const [Bs, st] = cfg.split(":");
	const B = Number(Bs);
	const stageBits = st.includes("x") ? Array(Number(st.split("x")[1])).fill(Number(st.split("x")[0])) : st.split(",").map(Number);
	const dim = dimFor[B];
	// candidate comps: variance order with chroma weighted
	const cand = pool(kind, 80).map((s) => ({ ...s, w: s.c === 0 ? 1 : Math.sqrt(cw) })).sort((a, b) => b.variance * b.w * b.w - a.variance * a.w * a.w).slice(0, dim);
	const scale = cand.map((s) => s.w);
	const tr = projectTrain(rows, kind, cand).map((v) => v.map((x, j) => x * scale[j]));
	const books = trainRvq(tr, dim, stageBits);
	const model = modelFor(kind, cand);
	const mse = (set) => set.reduce((a, v) => {
		const d = decode(encodeRvq(v, books, dim), books, dim);
		let s = 0;
		for (let j = 0; j < dim; j++) s += (v[j] - d[j]) ** 2;
		return a + s;
	}, 0) / set.length;
	const res = aggregate(images.map((img) => {
		const built = model.build(img.w32, img.h32, img.portrait);
		const c = fitLS(built, img.lab32);
		const idx = encodeRvq(c.map((x, j) => x * scale[j]), books, dim);
		// L1 refinement in the image domain
		const toCoefs = (ix) => decode(ix, books, dim).map((x, j) => x / scale[j]);
		let coefs = toCoefs(idx);
		const cost = (cf) => {
			const r = reconstruct(built, cf);
			for (let i = 0; i < r.length; i++) r[i] = img.lab32[i] - r[i];
			return l1Cost(r);
		};
		const l2 = scoreCoefs(model, img, coefs);
		let best = cost(coefs);
		for (let sweep = 0; sweep < 3; sweep++) {
			let changed = false;
			for (let s = 0; s < books.length; s++) {
				const keep = idx[s];
				let bi = keep;
				for (let ci = 0; ci < books[s].length; ci++) {
					if (ci === keep) continue;
					idx[s] = ci;
					const cc = cost(toCoefs(idx));
					if (cc < best) { best = cc; bi = ci; }
				}
				idx[s] = bi;
				if (bi !== keep) changed = true;
			}
			if (!changed) break;
		}
		coefs = toCoefs(idx);
		return { ...scoreCoefs(model, img, coefs), dE2: l2.dE, ssim2: l2.ssim };
	}));
	const corpusCoefs = images.map((img) => fitLS(model.build(img.w32, img.h32, img.portrait), img.lab32).map((x, j) => x * scale[j]));
	const constants = stageBits.reduce((a, b) => a + (1 << b), 0) * dim;
	console.log(`rvq ${B}b stages[${stageBits.join(",")}] dim ${dim} | L2-enc dE ${(images.reduce((a, _, i) => a, 0), 0) || ""}${res.dE ? "" : ""}| L1-refined ${fmt(res)} | coefMSE train ${(mse(tr) * 1e4).toFixed(1)} corpus ${(mse(corpusCoefs) * 1e4).toFixed(1)} | codebook constants ${constants}`);
}
for (const B of [20, 32, 48]) {
	const codec = buildCodec(kind, rows, B, { chromaWeight: cw });
	console.log(`scalar ${B}b round ${fmt(evalCodec(codec, images, { mode: "round" }))} | cd1 ${fmt(evalCodec(codec, images, { mode: "cd1" }))}`);
}
void loadTrain;
