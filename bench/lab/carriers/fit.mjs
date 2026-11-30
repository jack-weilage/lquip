// Shared encoder helpers for the carrier demo methods: pixel loading and tiny linear least squares.
export async function loadPixels(sharp, path, long = 48) {
	const meta = await sharp(path).metadata();
	const scale = long / Math.max(meta.width, meta.height);
	const w = Math.max(2, Math.round(meta.width * scale));
	const h = Math.max(2, Math.round(meta.height * scale));
	const data = await sharp(path).removeAlpha().toColourspace("srgb").resize({ width: w, height: h, fit: "fill" }).raw().toBuffer();
	return { w, h, data, aspect: meta.width / meta.height };
}

/** Solves min ||B c - y||² for each of 3 channels. basis(i) -> array of K weights for pixel i. Returns K×3 (0..255 floats). */
export function fitColours(px, K, basis, ridge = 1e-3) {
	const n = px.w * px.h;
	const ata = Array.from({ length: K }, () => new Float64Array(K));
	const aty = Array.from({ length: K }, () => new Float64Array(3));
	for (let i = 0; i < n; i++) {
		const b = basis(i % px.w, Math.floor(i / px.w));
		for (let p = 0; p < K; p++) {
			if (!b[p]) continue;
			for (let q = 0; q < K; q++) ata[p][q] += b[p] * b[q];
			for (let c = 0; c < 3; c++) aty[p][c] += b[p] * px.data[i * 3 + c];
		}
	}
	for (let p = 0; p < K; p++) { ata[p][p] += ridge; for (let c = 0; c < 3; c++) aty[p][c] += ridge * 128; }
	// Gauss-Jordan
	const m = ata.map((row, p) => [...row, ...aty[p]]);
	for (let col = 0; col < K; col++) {
		let piv = col;
		for (let r = col + 1; r < K; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
		[m[col], m[piv]] = [m[piv], m[col]];
		const d = m[col][col];
		for (let j = col; j < K + 3; j++) m[col][j] /= d;
		for (let r = 0; r < K; r++) if (r !== col) { const f = m[r][col]; if (f) for (let j = col; j < K + 3; j++) m[r][j] -= f * m[col][j]; }
	}
	return m.map((row) => [row[K], row[K + 1], row[K + 2]].map((v) => Math.max(0, Math.min(255, v))));
}

export function sse(px, K, basis, colours) {
	let s = 0;
	for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
		const b = basis(x, y);
		for (let c = 0; c < 3; c++) { let v = 0; for (let p = 0; p < K; p++) v += b[p] * colours[p][c]; s += (v - px.data[(y * px.w + x) * 3 + c]) ** 2; }
	}
	return s;
}
export const hex3 = (c) => "#" + c.map((v) => Math.round(v / 17).toString(16)).join("");
export const q16 = (c) => c.map((v) => Math.round(v / 17));
