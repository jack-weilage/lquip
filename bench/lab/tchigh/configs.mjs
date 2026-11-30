// Named generator configs; every harness method bench/methods/lab-tchigh-<name>.mjs builds one of these
// (bun bench/lab/tchigh/emit-methods.mjs rewrites the method files).
//   s<bits>  = sorted carrier, l="A,B[,C]" (2 or 3 ascending numbers); digits = decimal length of each number
//   f<bits>  = function-call carrier, l="--q(A,B,C,D[,E[,F]])"
//   n<W>x<H> = luma render nodes
const S96 = [14, 15]; // 34 B
const S103 = [15, 16]; // 36 B
const S129 = [12, 13, 14]; // 45 B
const S149 = [14, 15, 16]; // 51 B
const F199 = [15, 15, 15, 15]; // 72 B
const F265 = [16, 16, 16, 16, 16]; // 93 B
export const configs = {
	// --- hard cells + alpha-keyed SVG blur (recommended renderer) ---------------------------------
	"s96-n8x6": { digits: S96, nodes: [8, 6] },
	"s103-n8x6": { digits: S103, nodes: [8, 6] },
	"s103-n10x7": { digits: S103, nodes: [10, 7] },
	"s129-n9x6": { digits: S129, nodes: [9, 6] },
	"s129-n10x7": { digits: S129, nodes: [10, 7] },
	"s129-n12x8": { digits: S129, nodes: [12, 8] },
	"s149-n10x7": { digits: S149, nodes: [10, 7] },
	"s149-n12x8": { digits: S149, nodes: [12, 8] },
	"f199-n10x7": { carrier: "fn", digits: F199, nodes: [10, 7] },
	"f199-n12x8": { carrier: "fn", digits: F199, nodes: [12, 8] },
	"f265-n10x7": { carrier: "fn", digits: F265, nodes: [10, 7] },
	"f265-n12x8": { carrier: "fn", digits: F265, nodes: [12, 8] },
	"f318-n12x8": { carrier: "fn", digits: [16, 16, 16, 16, 16, 16], nodes: [12, 8] },
	// --- radial blobs, no filter ---------------------------------------------------------------------
	"s103-n8x6-blobs": { digits: S103, nodes: [8, 6], renderer: "blobs" },
	"s149-n12x8-blobs": { digits: S149, nodes: [12, 8], renderer: "blobs" },
	// --- decoder-form ablations (same payload layout as s129-n10x7) ---------------------------------------
	"s129-n10x7-cols": { digits: S129, nodes: [10, 7], order: "cols" },
	"s129-n10x7-poly": { digits: S129, nodes: [10, 7], dequant: "poly", mirror: false },
	// development configs used by the probes
	t2: { words: 2, cap: 2 ** 52 * 0.98, nodes: [10, 7], order: "cols", dequant: "poly", mirror: false, gainLevels: 4, chromaWeight: 2 },
	s3: { digits: S149, nodes: [12, 8], order: "cols", dequant: "poly", mirror: false, gainLevels: 4, chromaWeight: 2 },
};
// --- plain luma node grid (no transform): two 6-bit endpoints + one index per node, chroma as 2x2 cosines -------
const PCM = { luma: "pcm", carrier: "fn", gainLevels: 1, chromaDc: [12, 12] };
Object.assign(configs, {
	"pcm126-n8x6-q4": { ...PCM, nodes: [8, 6], pcm: { q: 4, E: 64, chromaBits: 18 }, digits: [16, 16, 16] },
	"pcm170-n10x7-q4": { ...PCM, nodes: [10, 7], pcm: { q: 4, E: 64, chromaBits: 18 }, digits: [16, 16, 16, 16] },
	"pcm211-n10x7-q6": { ...PCM, nodes: [10, 7], pcm: { q: 6, E: 64, chromaBits: 18 }, digits: [16, 16, 16, 16, 16] },
});
configs["pcm222-n12x8-q4"] = { ...PCM, nodes: [12, 8], pcm: { q: 4, E: 64, chromaBits: 18 }, digits: [16, 16, 16, 16, 16] };
