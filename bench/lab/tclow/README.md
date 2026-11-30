# tclow: transform codec on a bare `<img>`, one number per image

`<img l="4398112201" …>` plus one shared stylesheet. The number (at most 53 bits, written in decimal) holds
quantised transform coefficients of the picture in Oklab; the stylesheet unpacks it with `mod()`/`round()`,
dequantises with cubic polynomials, runs a separable inverse transform in `calc()` and paints the result as a small
grid of radial blobs (or, for the smallest decoder, as two crossed linear gradients). No JavaScript, no per-image
URL, no wrapper element, no filter, no constant `url()` in the stylesheet.

Everything here is produced by one generator, `gen.mjs`: a config goes in, the decoder CSS, a JS model of that
exact decoder and an analysis-by-synthesis encoder come out. Measured results are at the end of this file.

## Running

```bash
bun bench/lab/tclow/gen.mjs dct-d10 --css         # field layout, stylesheet size, the stylesheet itself
bun bench/lab/tclow/eval.mjs dct-d10 R=1.5        # model-side corpus score (no browser), with config overrides
bun bench/lab/tclow/sweep.mjs dct-d10 'nodes=[[6,4],[6,5],[8,6]]' 'R=[1.5,2]'   # grids of overrides
bun bench/lab/tclow/emit-methods.mjs              # (re)write bench/methods/lab-tclow-<config>.mjs
bun bench/run.mjs lab-tclow-dct-d10               # the real thing: Chromium render + harness score
bun bench/lab/tclow/fuzz.mjs dct-d10 --real       # CSS decoder vs JS model on random + corpus payloads
bun bench/lab/tclow/perf.mjs baseline lab-tclow-dct-d10   # style recalc + paint cost on a 200-placeholder page
bun bench/lab/tclow/show.mjs out.jpg kodim19,kodim03 'dct-d8' 'dct-d8 R=1.5'    # model-side contact sheet
```

Named configs live in `configs.mjs`. `d<N>` means "one decimal number of at most N digits" (markup `l="…"` is
N + 4 bytes), `b<N>` means "below 2^N".

Encodes are cached in `cache/enc-<hash>/` (hash of config + generated CSS + `VERSION`); the training
coefficients in `cache/train-dct-flip.f64`. Both are safe to delete.

## Config fields (`DEFAULTS` in gen.mjs)

| field | default | meaning |
|---|---|---|
| `basis` | `"dct"` | `"dct"`: cosines, separable decoder. `"pca"`: trained PCA basis (bench/lab/codec/basis.json), one dense matrix. `"pcar"`: PCA written as a sparse rotation (`rotMin` = smallest kept weight) in front of the separable decoder |
| `renderer` | `"blobs"` | `"blobs"`: nx×ny two-stop radial blobs, alpha-over, over a base colour. `"cross"`: L(x,y) ≈ g(y) + f(x) as two crossed 1-D gradients |
| `nodes` | `[5,4]` | blob grid `[nx, ny]`; for `cross` the number of x and y stops |
| `R`, `Ry` | `2`, `1.5` | blob radius in cells, horizontal / vertical |
| `tile` | `true` | paint each blob in its own background tile (`closest-side` ellipse) instead of a full-size layer |
| `digits` / `bits` | `8` / `null` | payload below 10^digits (capped at 2^53) or below 2^bits |
| `pow2` | `false` | restrict level counts to powers of two; `false` = mixed radix, which fills a decimal budget exactly |
| `gainLevels` | `4` | per-image gain multiplying every non-DC level |
| `chromaDc` | `[8,8]` | guaranteed level counts of the a and b DC, with L4-Lloyd (tail-aware) tables: the chroma guard |
| `chromaWeight` | `2` | weight of chroma distortion in the allocation |
| `chromaPool` | `2` | chroma candidates: cosines with u,v below this (or that many² PCA components) |
| `dequant` | `"poly"` | `"poly"`: levels are a cubic in the index (`polyDeg`); `"table"`: exact Lloyd tables through `if(style())`; `"uniform"`: linear |
| `sepFit` | `4` | ALS iterations that refit the separable control tables against the rendered blobs (0 = plain cosine samples) |
| `sepBase` | `false` | let the base colour follow every component (about −0.01 dE, +60 B brotli) |
| `meanMin` | `[.01,.004]` | mean-image terms below this are dropped unless their component is coded |
| `crossBlend` | `"add"` | cross renderer: `"add"` (difference chain, exact sum in sRGB, 4 layers) or `"hard"` (hard-light, 2 layers) |
| `carrier`, `attr` | `"attr"`, `"l"` | `l="N"` read with `attr(l type(*))`, or `style="--l:N"` |
| `fallback` | `false` | also emit a flat-colour declaration (DC fields only) for engines without `@function` |
| `refine`, `refineStarts` | `true`, `2` | exact-model coordinate descent in the encoder, from the best N per-gain starts |
| `matrix` | `"sampled"` | `"ls"` gives the DCT a dense least-squares matrix (diagnostic only) |
| `fixedLevels` | `null` | explicit level count per pool entry, skipping the allocation |

## How a decoder is derived

1. **Renderer and its linear model.** The blob composite is linear in the blobs' sRGB colours: pixel = Σ_j w_j(x,y)·colour_j with
   fixed weights (`blobWeights`: alpha = 1 − d/R, first blob on top, row-major, base colour last). The same weights
   applied to Oklab values are the linearised model used for training and for the encoder's first stage.
2. **Control vectors.** Each transform component k gets a vector M_k of "control values" (one per blob, plus the base).
   The decoder computes blob L = mean + Σ_k value_k·M_k (same for a, b) and paints `oklab(L a b)`.
   - `pca`: M_k = least-squares solve of the blob weights against the ideal basis image. Dense, nx·ny constants per component.
   - `dct`: M_(u,v) = PX[u] ⊗ PY[v]. Starting from cosine samples, `sepFit` refits PX and PY by alternating least
     squares so that the *rendered* result matches cos(πux)cos(πvy), weighted by training variance. This matters:
     with plain samples the edges are pulled towards the base colour and the 33-bit codec scores 9.15; with the
     fitted tables it scores 8.95, the same as a dense least-squares matrix (R = 1.7 at the time). The tables are no
     longer symmetric because the stacking order is not.
   - `pcar`: M_k = Σ V[k][(u,v)]·PX[u] ⊗ PY[v] over the PCA vector's entries ≥ `rotMin`.
3. **Scale.** Level tables are trained on ideal (orthonormal) coefficients of 958 held-out picsum crops plus mirrors
   (bench/lab/codec/train, the corpus photos were excluded there) and multiplied by s_k = ⟨ψ_k, φ_k⟩/⟨ψ_k, ψ_k⟩,
   where ψ_k is the rendered and φ_k the ideal basis image.
4. **Allocation (`trainCodec` in lib.mjs).** Coefficients are divided by a per-image contrast estimate; Lloyd-Max tables
   are trained for every level count; level counts grow greedily by best distortion drop per bit until the product of
   all level counts (times the gain levels) would exceed the payload limit. Level counts are not restricted to powers
   of two, so a 10-digit number is filled to 9 953 280 000 of 10^10. The a/b DC are fixed at `chromaDc` levels.
5. **Dequantisation.** For every field the level table is replaced by the cubic that fits it (exact up to 4 levels). The
   encoder uses the *fitted* table, so decoder and encoder agree; constants are rounded to 4 significant digits before
   the JS model is built, so model and CSS use the same numbers.
6. **Radix layout.** Fields are sorted by level count (gain first, widest last). Field f has place value
   S_f = Π_{g<f} m_g; payload = Σ idx_f·S_f; the decoder reads `mod(round(down, N / S_f), m_f)`. All values are exact in
   float64 because the payload is below 2^53 (checked by fuzzing up to 8.77e15).
7. **CSS.** One `@function --d(--n, …)` whose *typed default parameters* do all the per-image work once:
   `--b <number>: mod(round(down,var(--n)/S),m)` (index), `--c <number>: calc(mean + var(--g)*(p0 + var(--b)*(p1 + …)))`
   (value). For the separable decoder its result is `ny` calls of a row function
   `--r(y, q1…qV, --L0 <number>: calc(c00 + c01*q1 + …), --L1 …, --A0, --B0)` (the column transform, computed once per row
   through typed defaults that see the caller's parameters by dynamic scope), whose result is the row's `nx` blobs with
   `oklab(calc(L0 + L1*PX[1][i] + …) A0 B0)`. The rule is `[l]{background:--d(attr(l type(*)));background-size:…;background-repeat:no-repeat}`.
   The dense (`pca`) form writes every blob's sum explicitly inside `--d`.
8. **Encoder.** Target = the image at 32 px (long side) in Oklab. Stage 1: for each gain, coordinate descent on the
   linearised model (squared error, then mean Oklab distance), reusing `encodeQuant` of the codec lab. Stage 2: coordinate
   descent over every field, gain included, on the exact JS model of the decoder (oklab→sRGB with clamps, alpha-over in
   sRGB, back to Oklab). Stage 2 is worth 0.03–0.05 dE; 9–47 ms per image in total (timing.out).

## What I learned

- **The codec survives the trip into CSS.** Harness numbers land on the codec lab's ideal-rendering frontier
  (32 bits: 8.87 here vs 8.83–8.93 there; 48 bits: 8.18 vs 8.08–8.13) once the control tables are fitted to the renderer.
- **PCA is not worth its matrix.** With fitted separable tables the DCT decoder is 0.08–0.14 dE behind dense PCA on the
  corpus at 2.5–4x smaller brotli size and 1.5–1.9x less recalc; on the held-out set PCA is not ahead at 8 and 10 digits
  (12.13 vs 12.04, 11.51 vs 11.48) and 0.10 ahead at 15. The sparse rotation (`pcar`) gets 70% of the corpus gain at
  8 digits for +256 B brotli, nothing at 15 digits, and nothing on the held-out set.
- **Mixed radix is free quality**: 0.07 dE over power-of-two level counts at the same decimal length.
- **Cubic dequantisers are free**: exact Lloyd tables through `if()` are 0.02 dE *worse* and 160 B larger; uniform
  quantisers are 0.16 dE worse (0.05 on the held-out set) and 140 B smaller.
- **Decoder size** is dominated by dequantisation (4 constants and one `mod(round())` per field), not by the transform:
  the 2-D DCT decoder is only about 100 B brotli larger than the crossed-gradient one at equal bits. 53 bits cost 1.3 kB.
- **Render nodes.** More blobs help at every budget, also at 24 bits (8x6: 9.28 vs 5x4: 9.37 at 8 digits), and they hide
  the blob structure. Blob count is what recalc and paint scale with.
- **Recalc cost** (µs per element, baseline 115–125): crossed gradients 97–200; 5x4 blobs 307; 6x5 blobs 388–536;
  8x6 blobs 514–904; dense PCA 684–1530. Of the 830 µs of dct-d15, about 125 µs is unpacking and dequantising 22
  fields, about 330 µs is the row functions and creating 48 gradient layers, and about 340 µs is the 48 per-blob
  `calc()` sums (roughly 7 µs each). Untyped index parameters change nothing; untyped *value* parameters cost 2.5x.
- **Paint cost.** Full-size blob layers are expensive (11.6 ms first frame per placeholder for 48 blobs). Giving every blob
  its own background tile (`radial-gradient(closest-side, …) X Y` with one `background-size`) paints the same picture
  (fuzz: mean 0.7, max 7.5 of 255 at tile edges instead of 4.3) for 3.2 ms, about the baseline's cost.
- **Blob radius.** R = 1.5 cells gives the best dE but visible scallops along horizontal edges, worst on portrait
  images (the grid is stretched, not transposed). A wider horizontal radius (R = 2, Ry = 1.5) removes them for
  0.00–0.07 dE. `eval.mjs`/`sweep.mjs` print an out-of-band artefact measure for this (energy of the render in
  cosine frequencies ≥ 1.5 × the node count).
- **Crossed gradients** match the 2-D codec up to about 23 bits (9.62 vs 9.55 at 7 digits), fall behind at 26 bits
  (9.42 vs 9.34) and paint 3–4x faster than the baseline. The exact additive version needs four layers and
  `difference` blending; the two-layer hard-light version is 0.00–0.07 dE worse and the cheapest thing measured here.

## Extending to several numbers

- Fields already carry a place value `S`; give each a word index, restart `place` per word, and let `field()` in
  `emitCss` reference `var(--n1)`, `var(--n2)`… The outer function then takes several arguments
  (`--d(attr(l type(*)), attr(m type(*)))`), or the attribute holds the call itself (`l="--d(1,2,3)"`) as the carrier
  lab showed. `pack`/`unpack` are the only model-side functions that know about words.
- The allocation only needs `limit` to become the product of the word limits (check per word when packing fields).
- Above about 64 bits the codec lab found 8x6 nodes limiting; 12x8 blobs will cost roughly 2 ms of recalc per element with
  this decoder form, so a cheaper renderer or a coarser grid for the high-order terms is worth looking at first.

## Files

- `gen.mjs`: the generator (`build(cfg)`), renderers, CSS emission, encoder.
- `lib.mjs`: colour maths, training coefficients, blob weights, least squares, `trainCodec`, polynomial tables.
- `configs.mjs`: named configs; `method.mjs` + `emit-methods.mjs`: harness glue.
- `eval.mjs`, `sweep.mjs`, `show.mjs`: model-side scoring, sweeps and contact sheets.
- `fuzz.mjs`: CSS vs JS model. `perf.mjs`: recalc and paint cost.
- `probes/p01-constructs.mjs` (typed default parameters, dynamic scope, attr argument), `p02-debug.mjs`,
  `p03-recalc-parts.mjs` (where recalc time goes), `p04-scallop.mjs` (abandoned artefact metric, see the note in the file),
  `p05-fallback.mjs` (flat-colour fallback).
- `harness-corpus.out`, `harness-holdout.out`, `perf-1.out`, `perf-2.out`, `fuzz.out`: raw outputs behind the tables.

## Results (Chromium 158, `bun bench/run.mjs`)

Corpus = the 48 development images; holdout = 50 COCO photos, run once per method after everything was frozen
(`harness-corpus.out`, `harness-holdout.out`). The two reference rows' holdout numbers were computed with
`ref-holdout.mjs`, which does not write into bench/out. All tclow methods are bare `<img>`, no `url()` in the stylesheet.

| method | bits | B/img | corpus dE / ssim / psnr / dEBlur | holdout dE / ssim / psnr / dEBlur | css raw / brotli |
|---|---|---|---|---|---|
| baseline | 20 | 21.1 | 13.60 / 0.230 / 14.43 / 12.07 | 16.23 / 0.152 / 13.00 / 13.93 | 5581 / 511 |
| lab-priorart-abs-rada20 | 20 | 21.3 | 10.66 / 0.285 / 15.83 / 8.93 | 13.38 / 0.200 / 13.94 / 10.93 (not saved) | 5581 / 511 |
| lab-priorart-lumagrid-4x3-attr | 48 | 18.5 | 9.13 / 0.340 / 16.88 / 7.28 | 11.68 / 0.265 / 14.94 / 9.07 (not saved) | 3029 / 473 |
| dct-d7 | 23.2 | 11.0 | 9.55 / 0.325 / 16.55 / 7.75 | 12.46 / 0.246 / 14.60 / 9.97 | 2690 / 715 |
| dct-d8 | 26.5 | 12.0 | 9.34 / 0.336 / 16.71 / 7.52 | 12.04 / 0.262 / 14.82 / 9.56 | 3044 / 767 |
| dct-d10 | 33.2 | 14.0 | 8.86 / 0.367 / 17.00 / 7.03 | 11.48 / 0.294 / 15.17 / 8.92 | 3652 / 894 |
| dct-d12 | 39.8 | 16.0 | 8.56 / 0.399 / 17.25 / 6.64 | 11.08 / 0.330 / 15.39 / 8.47 | 4250 / 985 |
| dct-d15 | 49.8 | 19.0 | 8.14 / 0.437 / 17.53 / 6.24 | 10.50 / 0.382 / 15.76 / 7.84 | 5484 / 1209 |
| dct-d16 | 53 | 20.0 | 8.05 / 0.447 / 17.60 / 6.17 | 10.39 / 0.384 / 15.86 / 7.71 | 5910 / 1290 |
| dct-d8-n5x4 | 26.6 | 12.0 | 9.37 / 0.324 / 16.61 / 7.58 | 12.19 / 0.246 / 14.68 / 9.70 | 2738 / 697 |
| dct-d8-n8x6 | 26.5 | 12.0 | 9.28 / 0.347 / 16.73 / 7.47 | 12.01 / 0.266 / 14.82 / 9.53 | 3371 / 819 |
| dct-d10-n8x6 | 33.2 | 14.0 | 8.80 / 0.377 / 17.07 / 7.00 | 11.43 / 0.304 / 15.15 / 8.89 | 4011 / 952 |
| dct-d12-n8x6 | 39.8 | 16.0 | 8.52 / 0.411 / 17.29 / 6.64 | 10.98 / 0.339 / 15.43 / 8.42 | 4701 / 1090 |
| dct-d15-n6x5 | 49.8 | 19.0 | 8.21 / 0.423 / 17.47 / 6.27 | 10.68 / 0.353 / 15.63 / 8.04 | 5001 / 1113 |
| dct-b24 | 23.9 | 11.3 | 9.52 / 0.327 / 16.62 / 7.66 | 12.33 / 0.242 / 14.68 / 9.85 | 3080 / 761 |
| dct-b32 | 32 | 13.8 | 8.87 / 0.369 / 17.01 / 7.05 | 11.57 / 0.285 / 15.04 / 9.07 | 3697 / 880 |
| dct-b40 | 39.9 | 16.0 | 8.50 / 0.410 / 17.34 / 6.60 | 10.99 / 0.342 / 15.43 / 8.41 | 4701 / 1087 |
| dct-b48 | 48 | 18.6 | 8.18 / 0.437 / 17.53 / 6.29 | 10.54 / 0.374 / 15.70 / 7.95 | 5347 / 1189 |
| dct-d10-uniform | 33.2 | 14.0 | 9.02 / 0.365 / 16.86 / 7.16 | 11.53 / 0.292 / 15.16 / 8.95 | 3011 / 754 |
| dct-d10-table | 33.2 | 14.0 | 8.88 / 0.368 / 17.01 / 7.04 | 11.49 / 0.293 / 15.17 / 8.92 | 4452 / 1053 |
| dct-d10-style | 33.2 | 22.0 | 8.86 / 0.367 / 17.00 / 7.03 | 11.48 / 0.294 / 15.17 / 8.92 | 3657 / 883 |
| dct-d10-fallback | 33.2 | 14.0 | 8.86 / 0.367 / 17.00 / 7.03 | 11.48 / 0.294 / 15.17 / 8.92 | 4180 / 973 |
| pca-d8 | 26.5 | 12.0 | 9.20 / 0.350 / 16.78 / 7.39 | 12.13 / 0.263 / 14.83 / 9.58 | 10954 / 1958 |
| pca-d10 | 33.2 | 14.0 | 8.78 / 0.378 / 17.06 / 6.93 | 11.51 / 0.293 / 15.19 / 8.91 | 12986 / 2323 |
| pca-d15 | 49.8 | 19.0 | 8.06 / 0.458 / 17.58 / 6.18 | 10.40 / 0.399 / 15.85 / 7.80 | 28707 / 4869 |
| pcar-d8 | 26.5 | 12.0 | 9.24 / 0.342 / 16.79 / 7.42 | 12.07 / 0.263 / 14.84 / 9.58 | 4316 / 1023 |
| pcar-d10 | 33.2 | 14.0 | 8.82 / 0.380 / 17.01 / 6.96 | 11.48 / 0.297 / 15.18 / 8.92 | 5065 / 1169 |
| sep-d6 | 19.9 | 10.0 | 9.92 / 0.303 / 16.40 / 8.13 | 12.83 / 0.220 / 14.40 / 10.36 | 2610 / 608 |
| sep-d7 | 23.2 | 11.0 | 9.62 / 0.318 / 16.55 / 7.79 | 12.47 / 0.233 / 14.57 / 10.03 | 2847 / 645 |
| sep-d8 | 26.5 | 12.0 | 9.42 / 0.335 / 16.72 / 7.58 | 12.22 / 0.250 / 14.77 / 9.72 | 3413 / 726 |
| sep-d6-hard | 19.9 | 10.0 | 9.95 / 0.301 / 16.34 / 8.17 | 12.88 / 0.216 / 14.37 / 10.43 | 2050 / 553 |
| sep-d7-hard | 23.2 | 11.0 | 9.69 / 0.317 / 16.52 / 7.85 | 12.54 / 0.230 / 14.57 / 10.06 | 2287 / 597 |
| sep-d8-hard | 26.5 | 11.9 | 9.42 / 0.335 / 16.69 / 7.58 | 12.28 / 0.250 / 14.74 / 9.76 | 2756 / 681 |
| sep-b20-hard-style | 20 | 21.0 | 10.11 / 0.305 / 16.31 / 8.30 | 12.98 / 0.211 / 14.32 / 10.51 | 1682 / 475 |

Reading the table:

- Equal bytes against the best previous bare-img method: lumagrid 4x3 at 18.5 B scores 9.13 (holdout 11.68);
  `dct-b48` at 18.6 B scores 8.18 (holdout 10.54). `dct-d8` reaches 9.34 at 12.0 B; `dct-d10` at 14.0 B already beats
  lumagrid's 18.5 B on both sets (8.86 / 11.48).
- Targets of the brief: 24 bits 9.52 (≤ 9.6), 32 bits 8.87 (≤ 8.9), 48 bits 8.18 and 53 bits 8.05 (≤ 8.2).
- `style="--l:N"` instead of `l="N"` costs 8 more bytes per image (22.0 vs 14.0 at 10 digits); `data-l="N"` costs 5.
- `sep-b20-hard-style` is a drop-in for the shipped format (20 bits in `style="--lqip:N"`): 10.11 instead of 13.60 with a
  smaller stylesheet (475 vs 511 B brotli) and a quarter of the paint cost.

### Decode exactness (fuzz.out)

64 random payloads over the whole payload range (including 0 and the maximum, up to 8.77e15) plus the 48 corpus payloads,
rendered at 192x128 and 128x192, against `codec.render()`:

- blob decoders (dct, pca, pcar): mean channel difference 0.64–0.79 of 255, maximum 4.4–7.5, at most 0.064% of pixels
  off by more than 4. With `tile: false` the maximum is 3.9–4.3 and no pixel is off by more than 4; the rest is
  Chromium snapping background tiles to device pixels, plus gradient dithering and 8-bit layer compositing.
- crossed gradients: mean 0.44–0.56, maximum 2.0–2.4.

### Style recalc and paint (perf-1.out, perf-2.out)

200 placeholders of 240x160 on one page, headless software raster, shared 4-CPU machine; over a flat-colour page.

| method | recalc µs / element | first frame ms / element | repaint ms / element |
|---|---|---|---|
| baseline | 115–125 | 2.07–2.14 | 1.23–1.36 |
| lab-priorart-lumagrid-4x3-attr (12 blobs) | 302 | 2.67 | 1.50 |
| lab-priorart-lumagrid-8x6-180b (48 blobs) | 1088 | 10.48 | 7.56 |
| sep-b20-hard-style | 97 | 0.49 | 0.38 |
| sep-d7-hard | 141 | 0.64 | 0.29 |
| sep-d7 | 202 | 1.03 | 0.52 |
| dct-d8-n5x4 (20 blobs) | 307 | 1.87 | 1.27 |
| dct-d8 (30 blobs) | 388 | 2.43 | 1.39 |
| dct-d10 (30 blobs) | 460 | 2.59 | 1.80 |
| dct-d12 (30 blobs) | 536 | 2.53 | 1.75 |
| dct-d8-n8x6 (48 blobs) | 514 | 2.68 | 2.03 |
| dct-d15 (48 blobs) | 810 | 3.21 | 1.78 |
| dct-d16 (48 blobs) | 904 | 3.64 | 1.98 |
| pcar-d8 (30 blobs) | 595 | 2.70 | 1.59 |
| pca-d10 (30 blobs, dense) | 684 | 2.60 | 1.63 |
| pca-d15 (48 blobs, dense) | 1530 | 4.21 | 1.91 |

So the blob decoders paint at about the baseline's cost but take 3–8x its style recalc; the crossed-gradient
decoders are cheaper than the baseline on both counts.

## Browser support

Verified only in Chromium 158. The decoders need `@function` with typed parameters and defaults (Chrome 139+) and
`attr(l type(*))` (Chrome 133+; not needed with `carrier: "style"`); `dequant: "table"` also needs `if()` (Chrome 137+).
`mod()`, `round()`, `oklab()`, relative colours, `in srgb` gradients and `background-blend-mode` are widely available.
According to bench/lab/RESEARCH.md (not re-checked here) Safari 27.3 beta has all three and Firefox 161 has typed
`attr()` but neither `@function` nor `if()`. With `fallback: true` (+79 B brotli) an engine that does not know dashed
functions drops the main declaration at parse time and keeps a flat DC colour, checked in Chromium by removing the
main declaration (`probes/p05-fallback.mjs`, maximum channel difference 0.5).

## Caveats

- Chroma is close to flat (a/b DC plus at most one vertical term each), as in the codec lab's layouts: multi-coloured
  photos come out desaturated. The 3+3-bit DC guard keeps the overall hue.
- The encoder optimises the harness metric (mean Oklab distance at 32 px) against the decoder model.
- Portrait images use the same stretched basis and grid (no orientation switch), following the codec lab's finding.
- The rule sets the `background` shorthand (and, for blobs, `background-size`/`background-repeat`) on every `[l]` element;
  `l` is not a conforming attribute name (`attr: "data-l"` works and costs 5 bytes more).
- Recalc is 0.3–0.9 ms per placeholder for the blob decoders.

## Dead ends

- Plain cosine samples as control values (0.12–0.20 dE worse than fitted tables); dense matrices for the DCT (same dE
  as the fitted separable tables, 2.3–3.6x the brotli bytes).
- Exact Lloyd tables through `if()`; untyped value parameters (2.5x recalc); refining from all four gain starts
  (−0.003 to −0.013 dE); `sepBase` (−0.01 dE for +60 B).
- 4x3 blobs (model side, 8 digits, R = 1.5–2: 9.68–9.94 against 9.33–9.54 for 5x4); R = 1.5 as default (scallops);
  full-size blob layers.
- A row-deviation scallop metric (`probes/p04-scallop.mjs`), replaced by the out-of-band measure in `eval.mjs`.
- The top-field trick for shorter decimal strings (make index 0 the most likely level of the most significant field):
  estimated at about 0.2 B per image, not built.
