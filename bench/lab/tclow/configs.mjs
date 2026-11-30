// Named generator configs. Every harness method bench/methods/lab-tclow-<name>.mjs builds one of these
// (bun bench/lab/tclow/emit-methods.mjs rewrites the method files).
//   d<N>  = the payload is one decimal number of at most N digits; per-image markup l="…" is N + 4 bytes
//   b<N>  = the payload is below 2^N (strict bit budget)
export const configs = {
	// --- 2-D DCT on cone blobs, separable decoder (recommended) --------------------------------
	"dct-d7": { basis: "dct", digits: 7, nodes: [6, 5] },
	"dct-d8": { basis: "dct", digits: 8, nodes: [6, 5] },
	"dct-d10": { basis: "dct", digits: 10, nodes: [6, 5] },
	"dct-d12": { basis: "dct", digits: 12, nodes: [6, 5] },
	"dct-d15": { basis: "dct", digits: 15, nodes: [8, 6] },
	"dct-d16": { basis: "dct", digits: 16, nodes: [8, 6] },
	// same payloads sizes on more blobs (better dE, more recalc/paint) or fewer (cheaper)
	"dct-d8-n5x4": { basis: "dct", digits: 8, nodes: [5, 4] },
	"dct-d8-n8x6": { basis: "dct", digits: 8, nodes: [8, 6] },
	"dct-d10-n8x6": { basis: "dct", digits: 10, nodes: [8, 6] },
	"dct-d12-n8x6": { basis: "dct", digits: 12, nodes: [8, 6] },
	"dct-d15-n6x5": { basis: "dct", digits: 15, nodes: [6, 5] },
	// strict power-of-two budgets
	"dct-b24": { basis: "dct", bits: 24, nodes: [8, 6] },
	"dct-b32": { basis: "dct", bits: 32, nodes: [8, 6] },
	"dct-b40": { basis: "dct", bits: 40, nodes: [8, 6] },
	"dct-b48": { basis: "dct", bits: 48, nodes: [8, 6] },
	// decoder-size trade-offs at 10 digits
	"dct-d10-uniform": { basis: "dct", digits: 10, nodes: [6, 5], dequant: "uniform" },
	"dct-d10-table": { basis: "dct", digits: 10, nodes: [6, 5], dequant: "table" },
	"dct-d10-style": { basis: "dct", digits: 10, nodes: [6, 5], carrier: "style" },
	"dct-d10-fallback": { basis: "dct", digits: 10, nodes: [6, 5], fallback: true },
	// --- PCA on cone blobs, dense matrix decoder (slightly better dE, heavy stylesheet) ------------
	"pca-d8": { basis: "pca", digits: 8, nodes: [6, 5] },
	"pca-d10": { basis: "pca", digits: 10, nodes: [6, 5] },
	"pca-d15": { basis: "pca", digits: 15, nodes: [8, 6] },
	// PCA as a sparse rotation in front of the separable decoder (most of the PCA gain at low budgets, moderate stylesheet)
	"pcar-d8": { basis: "pcar", digits: 8, nodes: [6, 5], rotMin: 0.12 },
	"pcar-d10": { basis: "pcar", digits: 10, nodes: [6, 5], rotMin: 0.12 },
	// --- separable layout L = g(y) + f(x): two crossed 1-D gradients, no blobs -----------------------
	"sep-d6": { basis: "dct", renderer: "cross", digits: 6, nodes: [4, 5] },
	"sep-d7": { basis: "dct", renderer: "cross", digits: 7, nodes: [4, 5] },
	"sep-d8": { basis: "dct", renderer: "cross", digits: 8, nodes: [5, 6] },
	"sep-d6-hard": { basis: "dct", renderer: "cross", crossBlend: "hard", digits: 6, nodes: [4, 5] },
	"sep-d7-hard": { basis: "dct", renderer: "cross", crossBlend: "hard", digits: 7, nodes: [4, 5] },
	"sep-d8-hard": { basis: "dct", renderer: "cross", crossBlend: "hard", digits: 8, nodes: [5, 6] },
	// drop-in for the shipped format: 20 bits in style="--lqip:N", uniform quantisers, smallest decoder
	"sep-b20-hard-style": { basis: "dct", renderer: "cross", crossBlend: "hard", bits: 20, pow2: true, dequant: "uniform", nodes: [4, 5], carrier: "style", attr: "lqip" },
};
