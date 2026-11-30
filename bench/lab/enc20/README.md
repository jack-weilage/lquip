# enc20: drop-in upgrade for the shipped 20-bit format

Same integer layout, same pixels from the same integer. Three independent pieces:

1. `encoder.mjs`: an analysis-by-synthesis encoder (pure JS, no imports, about 4 ms per image).
2. `decoders.mjs`: pixel-identical decoder stylesheets (`@property`, `@function`, `attr()` carrier).
3. `tweaks.mjs`: decoder-constant changes that are *not* drop-in, measured for reference.

All numbers below are real harness runs in Chromium 158 (`bun bench/run.mjs lab-enc20-*`).

## Results

| method (decoder CSS = shipped unless noted) | corpus dE / ssim / psnr / dEBlur | holdout dE / ssim / psnr / dEBlur | encode |
| --- | --- | --- | --- |
| `baseline` (shipped encoder) | 13.60 / 0.230 / 14.43 / 12.07 | 16.23 / 0.152 / 13.00 / 13.93 | sharp only |
| `lab-enc20-cast` (**recommended**: stage 1 + Oklab L2 + mean-chroma term) | 10.89 / 0.276 / 15.99 / 9.10 | 13.72 / 0.192 / 14.18 / 11.13 | 4.3 ms |
| `lab-enc20-s1` (stage 1 only: exhaustive Y'CbCr least squares) | 10.82 / 0.279 / 16.03 / 8.99 | 13.72 / 0.189 / 14.26 / 11.11 | 1.5 ms |
| `lab-enc20-l2` (stage 1 + Oklab squared error) | 10.79 / 0.280 / 16.04 / 8.95 | 13.67 / 0.191 / 14.23 / 11.06 | 4 ms |
| `lab-enc20-l1` (stage 1 + mean Oklab distance = the harness metric; reference only) | 10.62 / 0.286 / 15.97 / 8.85 | 13.38 / 0.196 / 14.13 / 10.89 | 4 ms |

Global colour cast (|mean a,b of render - of source| x100, `castcheck.mjs`), mean / worst image:
corpus baseline 3.0 / 7.6, s1 1.8 / 3.5, cast 1.3 / 2.5; holdout baseline 2.5 / 7.9, s1 1.3 / 4.7, cast 1.0 / 2.5.

The objective matters little: every variant lands within 0.3 dE of the others, and using the
harness metric itself as the objective buys only 0.27 (corpus) / 0.34 (holdout) dE over the
recommended one. The gain over the shipped encoder (2.7 corpus, 2.5 holdout) is not metric overfit.

## The encoder (`encoder.mjs`)

`encodeLQIP(data, width, height, channels)` takes raw 8-bit pixels (what sharp's `.raw()` returns
for the library's 64px analysis copy) and returns the same signed integer `generateLQIP` returns.

- Forward model: hard-light with a grey source is affine in the backdrop, so `out = M*base + N`.
  Checked against Chromium on 2048 random payloads x 3 box shapes (`fuzz-model.mjs`): per pixel the
  difference is gradient dither (max 6/255, mean abs 0.9, mean signed 0.01); averaged over 8x8
  blocks the encoder's own tables are within 1.0/255 (mean 0.09).
- Stage 1 is an exact exhaustive search of all 2^20 payloads for least squares in Y'CbCr on an
  18x12 grid (`verify-encoder.mjs` compares it with brute force: identical argmin on every case).
  The sums factor over the layer stack because cells 0/3 and 1/2 share the same multiplier, so only
  64 distinct `M` fields exist.
- Stage 2 re-scores the best cell pattern of the 8 best base colours in Oklab (squared error +
  8 x squared error of the mean chroma) and runs two coordinate-descent sweeps over the cells.
- Speed (`bench-encoder.mjs`, 48 corpus images, after the downscale): mean 4.3 ms in Bun, 3.5 ms in
  Node; stage 1 alone 1.5 ms; images with transparency 9 to 11 ms; first call builds tables (20 to 35 ms).

### Porting into `src/index.ts`

1. Copy `encoder.mjs` to `src/abs.ts`. It is plain typed-array code; add types, drop the study
   knobs (`lumaWeight`, `power`, `satWeight`) and the `decoder` override, and take `SHIPPED.L/a/b`
   from `bitsToOklab` in `src/encode.ts` so the tables cannot drift from the CSS.
2. In `generateLQIP`, keep the existing 64px `small` buffer and replace everything after it with
   `return encodeLQIP(small.data, small.info.width, small.info.height, small.info.channels);`
   `dominantColor`, `findOklabBits` and `quantizeCell` become unused. The `fast` option has nothing
   left to switch (the 18x12 analysis grid is far coarser than 64px); keep it as a no-op.
3. Tests that assert the old heuristic must change. `port-check.mjs` shows why: for a flat `#808080`
   the shipped encoder emits cells `111111` (renders 12.2 dE too dark, because no cell grey is
   neutral) and the new one `212121` (3.0 dE); for `#f0f0f0` the new one emits `333333`. So
   "flat images are not darkened or lightened by their cells" (cells in {1,2}) fails by design;
   assert on the rendered error instead (a 20-line forward model is in `model.mjs`).
4. Transparent pixels are weighted by alpha, a fully transparent image returns a fixed neutral value.

## Decoders (`decoders.mjs`)

All 22 candidates paint exactly the shipped pixels: 0 of 39,321,600 pixels differ over 2048 random
payloads at 120x80 and 80x120 (`ident.mjs`, output in `ident.out`), and 0 px differ on the corpus and
holdout harness renders (`pixdiff.mjs`). Recalc is CDP `RecalcStyleDuration` for 200 placeholders
(`perf.mjs`, `perf.out`); paint recording is 14 ms for all of them.

| decoder | raw / gzip / brotli | recalc per element | needs |
| --- | --- | --- | --- |
| shipped | 5581 / 652 / 511 | 508 us | Chrome 125, Firefox 128, Safari 18 |
| `shippedProp`: shipped + 7 `@property` rules | 6108 / 725 / 588 | 221 us | same as shipped |
| `fn`: smallest `@function` form | 625 / 354 / 320 | 668 us | `@function` |
| `fnC`: `@function`, typed grey + `color(srgb ...)` stops | 879 / 353 / 318 | 178 us | `@function` |
| `fnFlatC` (`lab-enc20-fn`): fnC + flat base colour outside `@supports (background:--g(1))` | 1056 / 387 / 344 | 167 us | flat colour everywhere, blobs with `@function` |
| `fnAttrFlatC` (`lab-enc20-attr`): same, reads `l="N"` via `attr(l type(*))` | 1042 / 381 / 337 | 178 us | typed `attr()` (+ `@function` for blobs) |
| `fnDualFlatC` (`lab-enc20-dual`): accepts `style="--lqip:N"` and `l="N"` | 1101 / 407 / 365 | 159 to 176 us | as above |

- The cheapest real win needs no new syntax: registering the seven colour custom properties makes
  each colour compute once instead of at every gradient stop (2.3x less style recalc).
- The golfed `@function` decoder is slower than shipped; the typed form is 2.9x faster than shipped.
- `l="N"` is 10.4 B per image against 21.4 B raw, but after gzip/brotli of a realistic page the
  carriers cost the same (5.0 vs 5.2 B gzip, 3.9 vs 4.1 B brotli per image; `wire.mjs`).
- Fallback pitfall: a second `background` declaration that contains `var()` always parses, wins
  the cascade and computes to nothing in engines without `@function`. Use `@supports` (fnFlatC).
- Not tested outside Chromium. Engines without `@function` get the flat base colour only.

## Decoder tweaks (not drop-in; stage-1 optimal encoder each; `tweak-exp.mjs`)

| tweak | corpus dE / ssim / psnr | holdout dE / ssim / psnr |
| --- | --- | --- |
| none (`lab-enc20-s1`) | 10.82 / 0.279 / 16.03 | 13.72 / 0.189 / 14.26 |
| a/b step 0.0875 -> 0.05 (`-tweak-ab05`) | 10.65 / 0.283 / 16.20 | 13.63 / 0.190 / 14.29 |
| Gaussian falloff, radius x1.25 (`-tweak-gauss125`) | 10.74 / 0.278 / 16.19 | 13.66 / 0.180 / 14.29 |
| cell greys 25/50/60/75% (`-tweak-greys50`) | 10.93 / 0.275 / 16.03 | 13.72 / 0.188 / 14.29 |
| normal blending, base L shifted per cell (`-tweak-normal`) | 11.53 / 0.248 / 15.69 | 14.25 / 0.163 / 14.03 |
| a/b step .045 + L .25-.85 + radius x1.25 (`-tweak-combo`) | 10.62 / 0.272 / 16.24 | 13.59 / 0.173 / 14.34 |

The a/b range is the best single tweak, and it mostly improves colour (cast 1.8 -> 1.1, worst 3.5 -> 2.4)
rather than dE. Nothing here is worth a format break: with an optimal encoder the format saturates near 10.6.

## Visual check (`sheets/`)

Compared with the shipped encoder, the new one keeps the average colour instead of the dominant
histogram bin. Images that are half blue sky therefore turn neutral grey with light/dark structure
where the shipped encoder shows flat blue (corpus: kodim21, p-land-13; holdout: the stop sign,
overpass, airfield and baseball images). Their mean colour really is near neutral (kodim21: a -0.8,
b 0.3 x100), so this is taste, not error, but it is the visible difference to expect. A saturation
term (`satWeight`) does not bring the sky hue back and costs 0.15 dE. The mean-chroma term in the
recommended objective fixed the hue drifts stage 1 alone showed (kodim04 mauve, p-land-12 salmon,
p-land-14 teal).

## Files

`encoder.mjs` encoder; `model.mjs` reference forward model; `decoders.mjs`, `ident.mjs`, `perf.mjs`,
`pixdiff.mjs`, `probe-supports.mjs`, `wire.mjs` decoders; `tweaks.mjs`, `tweak-exp.mjs`,
`fuzz-tweaks.mjs` tweaks; `exp.mjs`, `castcheck.mjs`, `sheets.mjs`, `bench-encoder.mjs`,
`verify-encoder.mjs`, `fuzz-model.mjs`, `port-check.mjs` experiments and checks.
