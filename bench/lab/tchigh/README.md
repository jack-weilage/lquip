# tchigh: the transform codec on a bare `<img>`, several numbers per image (96 to 318 bits)

`<img l="50921411094162,637385222807812,5721204511234567" …>` plus one shared stylesheet. This lab is a fork of
`bench/lab/tclow` (read its README first: same training data, same encoder idea, same `@function` decoder style) that
spreads the payload over two to six decimal numbers of up to 53 bits each.

**Who wrote this file.** The agent that built the lab stopped before writing a report. This README was written
afterwards by an independent audit (`bench/lab/verify/tchigh-report/`), from the code, the lab's raw outputs
(`harness-*.out`, `perf-*.out`) and new measurements. Everything in it was re-measured in Chromium 158 unless it is
marked *recorded* (taken from the lab's own output files, not repeated) or *inferred* (read from the code, not tested).
The generator, the library and the 21 method files are unchanged; the audit added `README.md`, `frontier.mjs`,
`frontier.json`, `wire-corpus.out` and `wire-holdout.out`.

## Short version

- The numbers in `harness-corpus.out` and `harness-holdout.out` are real: all 21 corpus lines and all 19 holdout
  lines reproduce to the last printed digit, and fresh encodes without the disk cache give the same payloads.
- The decode is exact. Every field index the stylesheet extracts equals the JS model's for 6,088 payloads over ten
  configs (420,749 values, zero mismatches), including all-zero, all-max, field boundaries and words up to 8.997e15.
- As a bare `<img>` method it owns the wire-cost range from 17 to about 41 bytes per image under brotli-11. It does not
  fill the lower half of the "10 to 23 byte" gap: its cheapest rung costs 17.3 wire bytes.
- The price is CPU and stylesheet size: 1.1 to 3.4 ms of style recalc per placeholder (baseline 0.11 ms) and a
  1.9 to 3.6 kB (brotli) stylesheet.
- The plain variant without a transform (`pcm`) needs 14 to 38% more wire bytes for the same dE, but its stylesheet is
  0.9 kB and its recalc 0.6 to 0.8 ms. For pages with fewer than roughly 200 to 450 placeholders per stylesheet
  download it transfers fewer bytes in total.
- The function-call carrier (`l="--q(…)"`) turns the attribute into the value of the `background` property. Arbitrary
  attribute content can paint any colour or gradient, call any `@function` on the page and read any custom property.
  It cannot load a URL in Chromium 158. The sorted carrier (`l="A,B,C"`) does not have this problem.

## Running

```bash
bun bench/lab/tchigh/gen.mjs s149-n12x8 --css        # field layout, stylesheet size, the stylesheet
bun bench/lab/tchigh/eval.mjs s96-n8x6 'digits=[12,13]'   # model-side corpus score (no browser), with overrides
bun bench/lab/tchigh/emit-methods.mjs                # (re)write bench/methods/lab-tchigh-<config>.mjs
bun bench/run.mjs lab-tchigh-s149-n12x8 [--corpus holdout]   # Chromium render + harness score
bun bench/lab/tchigh/fuzz.mjs s149-n12x8 --real      # full render against the JS model
bun bench/lab/tchigh/fuzz-nodes.mjs s149-n12x8       # node colours with the filter off against the JS model
bun bench/lab/tchigh/perf.mjs baseline lab-tchigh-s149-n12x8   # recalc and paint cost, 200 placeholders
bun bench/lab/tchigh/frontier.mjs                    # wire cost + combined frontier -> frontier.json
```

Encodes are cached in `cache/enc-<hash>/` (hash of config, generated CSS and `VERSION`); safe to delete.

## Design

### Payload: mixed-radix fields packed into words

As in tclow, the picture at 32 px is described by quantised cosine (DCT) coefficients in Oklab. Each coded coefficient
is a *field* with its own number of levels (2 to 64, not restricted to powers of two), and there is one *gain* field
(8 levels) that scales every non-DC coefficient of the image.

1. **Candidates.** Every luma cosine that the render grid can show (`u < nx`, `v < ny`) and four chroma cosines per
   channel (`u, v < 2`). The a and b DC start at 8 levels with tail-aware tables (the chroma guard of tclow).
2. **Allocation** (`allocate` in `lib.mjs`). Level counts grow greedily by best distortion drop per bit, chroma
   distortion weighted 3x, until the product of all level counts reaches the total capacity of the words.
3. **Packing** (`packWords`). The fields are distributed over the words (best fit, largest first) so that the product
   of the level counts in a word stays below that word's range. Greedy steps are undone until everything fits, then
   the room left in each word is refilled. A word's value is `Σ index_f · S_f` with place value
   `S_f = Π` of the level counts before it; fields are ordered by level count, widest on top.
4. **Result.** For example `s149-n12x8`: 64 coded cosines + gain in three words of 46.5, 49.5 and 52.8 bits. Luma gets
   57 of the 64 cosines; chroma gets a DC, one vertical, one horizontal and one mixed term per channel at most.

### Carriers

Both carriers need `attr(l type(*))` (the attribute text is parsed as CSS) and `@function`.

**Sorted list, `l="A,B"` or `l="A,B,C"` (configs `s…`).** The rule is `[l]{background:--d(attr(l type(*)))}`. The
whole list arrives in one untyped parameter `--n`; the words are split with
`--n0:min(var(--n))`, `--n1:clamp(var(--n))`, `--n2:max(var(--n))` (two words: `min` and `max`). For this to return
the words in their intended order the list must be ascending, so the encoder *lifts* each later word above the range
of the previous one: the top field of word *w* is stored as `index + off`, and the decoder subtracts `off` again
(`(round(down,var(--n1)/S) - off)`). Word lengths are chosen as consecutive decimal lengths (14, 15, 16 digits) so
that little range is lost.

- Ascending is guaranteed by construction, not per image: for every config the largest value of word *w* is below
  the smallest value of word *w+1* (checked from the field layout, and on every tested payload). If the lifted range
  does not fit below 10^digits or 2^53, the generator shrinks the word by 3% and re-allocates at build time; there is
  no image for which encoding can fail.
- Cost of sorting: 0.28 to 0.53 bits against the same digit lengths in the function carrier (s96 0.32, s103 0.28,
  s129 0.53, s149 0.34).
- What sorting buys on the wire: nothing measurable. Wrapping the same words as `--q(…)` adds 5 raw bytes but
  between −0.3 and +0.3 brotli bytes (s96: 17.25 vs 17.42 B br11; s149: 24.98 vs 24.75 B).
- What sorting really buys is that the attribute is only ever read as a list of numbers (see Robustness).
- The generator limits this carrier to three numbers (there is no fourth splitting function), i.e. about 149 bits.

**Function call, `l="--q(A,B,C,D)"` (configs `f…` and `pcm…`).** The rule is `[l]{background:attr(l type(*))}`: the
attribute *is* the declaration value, a call of the decoder function with one argument per word. No ordering
constraint, any number of words (the lab goes to six, 318 bits).

### Dequantisation

Default `dequant: "tan"`: the level of index *i* is `C + A·tan(B·i − D)`, a four-constant curve fitted to the trained
Lloyd table. It needs the index only once, so the field expression can be written inline and no typed index parameter
is needed (tclow's cubic needs the index three times). Fields with two levels are a straight line. The encoder uses
the fitted, rounded constants, so encoder and decoder agree. `s129-n10x7-poly` is the cubic variant for comparison
(corpus 6.54 against 6.57, +210 B brotli, recorded recalc 2.27 against 1.75 ms).

### Inverse transform

Separable, strip by strip. The outer function (`--d` or `--q`) holds one typed `<number>` parameter per coded cosine
(unpack, dequantise, multiply by the gain, add the mean). Its result is one call `--c(position, cos constants…)` per
row. The strip function `--c` computes the vertical transform once per row in typed default parameters (`--L0…`,
`--A0`, `--B0`, which see the outer parameters through dynamic scope) and then, because the cell kernel is symmetric,
the even and the odd half of every node's horizontal sum (`--E0…`, `--O0…`), so node *k* is `E + O` and its mirror
node `E − O` (`mirror: true`). `order: "cols"` does the same per column (`s129-n10x7-cols`: same picture, recorded
recalc 2.05 against 1.75 ms).

### Renderers

- **cells** (default). Each row is one `linear-gradient(90deg, …)` with hard stops, one `oklab(L a b / .8)` per node,
  in its own background tile (`background-size: 100% calc(1/ny + 1.5px)`, placed one pixel early so that pixel
  snapping never leaves a gap). A constant SVG filter in a `data:` URL (the only `url()`, identical for every image:
  allowed by the bench rules but must be called out) then blurs the cells with σ = 0.5 cell, renormalises at the
  element edge, and keys on alpha: pixels at alpha 0.8 are the placeholder and get blurred, fully opaque pixels are
  the loaded image and are composited on top untouched. Measured: an opaque image inside `<img l=…>` renders
  pixel-identically with and without the stylesheet (maximum difference 0).
- **blobs** (`…-blobs`). tclow's renderer: one two-stop `radial-gradient(closest-side, colour, transparent)` per node
  in its own tile, alpha-over, over a base colour. No filter, no `url()`.

### pcm variants (no transform)

`pcm126-n8x6-q4`, `pcm170-n10x7-q4`, `pcm211-n10x7-q6`, `pcm222-n12x8-q4`. Luma is not transformed at all: two 6-bit
endpoints `lo` and `hi` per image and one index per node with `q` levels (4 or 6), node lightness
`lo + (hi − lo)·index/(q − 1)`. Chroma is the same four cosines per channel with a fixed 18-bit budget, no gain.
A whole row of node indices stays inside one word (`q^nx` per row) so the row function can peel its nodes off with
`mod(round(down, word/(place·q^k)), q)`. Function carrier and cells renderer only. Bits: nodes·log2(q) + 12 + 18.
The packing is loose: pcm126 uses three 16-digit words for 126 bits, and pcm211 spends a fifth word on a value below 15.

### Configs (`configs.mjs`)

| config | carrier, digits per word | nodes | renderer | what it is for |
|---|---|---|---|---|
| `s96-n8x6` | sorted, 14+15 | 8x6 | cells | cheapest rung |
| `s103-n8x6`, `s103-n10x7` | sorted, 15+16 | 8x6, 10x7 | cells | largest two-number payload |
| `s129-n9x6`, `-n10x7`, `-n12x8` | sorted, 12+13+14 | 9x6, 10x7, 12x8 | cells | three numbers, node-grid comparison |
| `s149-n10x7`, `-n12x8` | sorted, 14+15+16 | 10x7, 12x8 | cells | largest sorted payload |
| `f199-n10x7`, `-n12x8` | function, 4x15 | 10x7, 12x8 | cells | |
| `f265-n10x7`, `-n12x8` | function, 5x16 | 10x7, 12x8 | cells | |
| `f318-n12x8` | function, 6x16 | 12x8 | cells | top of the ladder |
| `s103-n8x6-blobs`, `s149-n12x8-blobs` | sorted | 8x6, 12x8 | blobs | no filter, no `url()` |
| `s129-n10x7-cols`, `-poly` | sorted, 12+13+14 | 10x7 | cells | ablations: per-column strips, cubic dequantiser |
| `pcm126/170/211/222` | function, 3 to 5 x16 | 8x6, 10x7, 12x8 | cells | no transform |
| `t2`, `s3` | | | | development configs of the probes, no method file |

## Results

`bun bench/run.mjs`, Chromium 158. Corpus = the 48 development images, holdout = 50 COCO photos. *raw B* is the
attribute text (`l="…"`), *wire B* the marginal bytes per image in the critic's 48-image gallery page under
brotli-11 / brotli-5 / gzip-9 (corpus payloads; holdout wire bytes are within 0.6 B, see `frontier.json`).
Recalc is µs per element on a 200-placeholder page: first number re-measured by the audit, second *recorded* by the lab.

| method | bits | raw B | wire B br11 / br5 / gz9 | corpus dE / ssim / psnr / dEBlur | holdout dE / ssim / psnr / dEBlur | css raw / brotli | recalc µs (audit; recorded) |
|---|---|---|---|---|---|---|---|
| s96-n8x6 | 95.9 | 34.0 | 17.3 / 20.1 / 24.0 | 6.99 / 0.563 / 18.40 / 5.02 | 9.05 / 0.507 / 16.69 / 6.29 | 8176 / 1925 | 1083; 1139 |
| s103-n8x6 | 102.5 | 35.9 | 18.1 / 21.3 / 25.2 | 6.91 / 0.571 / 18.47 / 4.93 | 8.96 / 0.514 / 16.72 / 6.17 | 8493 / 1972 | -; 1152 |
| s103-n10x7 | 102.5 | 35.9 | 18.1 / 21.1 / 25.3 | 6.85 / 0.585 / 18.55 / 4.93 | 8.79 / 0.531 / 16.89 / 6.03 | 9224 / 2094 | 1473; 1411 |
| s129-n9x6 | 128.8 | 44.9 | 22.5 / 26.8 / 31.5 | 6.58 / 0.608 / 18.78 / 4.61 | 8.57 / 0.550 / 16.98 / 5.78 | 10257 / 2245 | -; 1407 |
| s129-n10x7 | 128.9 | 45.0 | 22.7 / 26.5 / 31.6 | 6.57 / 0.619 / 18.81 / 4.65 | 8.42 / 0.574 / 17.11 / 5.69 | 11206 / 2393 | 1749; 1746 |
| s129-n12x8 | 128.9 | 45.0 | 22.4 / 26.6 / 31.7 | 6.50 / 0.630 / 18.89 / 4.58 | 8.31 / 0.584 / 17.20 / 5.62 | 12087 / 2524 | -; 2295 |
| s149-n10x7 | 148.7 | 51.0 | 24.9 / 30.2 / 35.9 | 6.35 / 0.643 / 19.03 / 4.43 | 8.13 / 0.596 / 17.33 / 5.40 | 11938 / 2527 | -; 2109 |
| s149-n12x8 | 148.7 | 51.0 | 25.0 / 30.4 / 35.8 | 6.28 / 0.647 / 19.08 / 4.39 | 8.03 / 0.606 / 17.41 / 5.34 | 12920 / 2719 | 2445; 2419 |
| f199-n10x7 | 199.1 | 71.8 | 32.1 / 39.9 / 46.9 | 6.01 / 0.679 / 19.33 / 4.08 | 7.78 / 0.632 / 17.53 / 5.04 | 13751 / 2802 | -; 2270 |
| f199-n12x8 | 198.8 | 71.8 | 32.4 / 40.1 / 46.8 | 5.91 / 0.692 / 19.41 / 4.04 | 7.56 / 0.660 / 17.73 / 4.88 | 15573 / 3140 | 2823; 2839 |
| f265-n10x7 | 264.8 | 92.8 | 41.6 / 51.9 / 60.0 | 5.80 / 0.698 / 19.49 / 3.92 | 7.52 / 0.654 / 17.71 / 4.76 | 14431 / 2924 | -; 2156 |
| f265-n12x8 | 264.7 | 92.7 | 41.3 / 52.1 / 59.5 | 5.60 / 0.731 / 19.70 / 3.82 | 7.18 / 0.690 / 18.02 / 4.54 | 18039 / 3502 | 3117; 3256 |
| f318-n12x8 | 317.8 | 109.8 | 49.4 / 61.9 / 70.4 | 5.47 / 0.740 / 19.83 / 3.69 | 7.03 / 0.704 / 18.13 / 4.42 | 18863 / 3627 | -; 3364 |
| s103-n8x6-blobs | 102.5 | 36.0 | 18.4 / 21.5 / 25.1 | 7.02 / 0.561 / 18.41 / 5.06 | 9.03 / 0.500 / 16.68 / 6.29 | 8173 / 1796 | -; 1321 |
| s149-n12x8-blobs | 148.7 | 51.0 | 25.2 / 30.3 / 35.9 | 6.29 / 0.648 / 19.06 / 4.38 | 8.10 / 0.599 / 17.35 / 5.41 | 13166 / 2644 | 2900; 2931 |
| s129-n10x7-cols | 128.9 | 45.0 | 22.7 / 26.5 / 31.6 | 6.57 / 0.619 / 18.82 / 4.64 | not run | 10744 / 2428 | -; 2051 |
| s129-n10x7-poly | 128.9 | 45.0 | 22.6 / 26.5 / 31.9 | 6.54 / 0.619 / 18.84 / 4.61 | not run | 13561 / 2603 | -; 2266 |
| pcm126-n8x6-q4 | 126 | 49.8 | 22.5 / 26.3 / 31.1 | 7.03 / 0.596 / 18.57 / 5.17 | 8.87 / 0.551 / 16.88 / 6.17 | 3108 / 872 | 637; 653 |
| pcm170-n10x7-q4 | 170 | 63.6 | 28.8 / 34.7 / 40.6 | 6.56 / 0.654 / 19.02 / 4.79 | 8.14 / 0.626 / 17.41 / 5.50 | 3432 / 914 | 816; 855 |
| pcm211-n10x7-q6 | 210.9 | 77.3 | 34.8 / 42.3 / 49.1 | 6.16 / 0.684 / 19.34 / 4.33 | 7.77 / 0.648 / 17.60 / 5.12 | 3457 / 914 | 828; 944 |
| pcm222-n12x8-q4 | 222 | 81.3 | 36.3 / 44.0 / 50.6 | 6.21 / 0.699 / 19.37 / 4.61 | 7.60 / 0.678 / 17.83 / 5.18 | 3787 / 979 | -; - |
| *for comparison* | | | | | | | |
| tclow-dct-d16 | 53 | 20.0 | 10.3 / 11.5 / 13.7 | 8.05 / 0.447 / 17.60 / 6.17 | 10.39 / 0.384 / 15.86 / 7.71 | 5910 / 1290 | 912; 881 |
| lumagrid-6x4-84b | 84 | 42.8 | 16.5 / 18.3 / 22.2 | 7.99 / 0.457 / 17.67 / 6.06 | 10.25 / 0.397 / 15.81 / 7.52 | 5573 / 610 | -; - |
| lumagrid-8x6-107b | 107 | 54.3 | 21.0 / 24.1 / 28.8 | 7.55 / 0.574 / 18.19 / 5.75 | 9.30 / 0.537 / 16.51 / 6.70 | 10762 / 959 | -; - |
| lumagrid-8x6-180b | 180 | 82.0 | 32.9 / 38.7 / 44.7 | 6.48 / 0.618 / 18.93 / 4.49 | 8.39 / 0.565 / 17.11 / 5.60 | 42391 / 2524 | 1047; 1126 |
| lumagrid-12x8-227b | 227 | 100.7 | 40.1 / 48.4 / 54.7 | 6.31 / 0.684 / 19.32 / 4.75 | 7.72 / 0.668 / 17.75 / 5.29 | 83822 / 4381 | -; - |
| font2-n14 (wrapper) | 91 | 19.1 | 15.8 / 16.8 / 18.0 | 7.46 / 0.522 / 18.27 / 5.41 | 9.40 / 0.479 / 16.49 / 6.56 | 3895 / 1923 | -; - |
| font2-n24 (wrapper) | 156 | 28.1 | 23.7 / 24.3 / 26.0 | 6.65 / 0.614 / 19.05 / 4.59 | 8.47 / 0.565 / 17.11 / 5.58 | 3895 / 1923 | -; - |
| font2-n48 (wrapper) | 312 | 55.7 | 46.0 / 47.3 / 50.0 | 5.50 / 0.749 / 20.22 / 3.72 | 6.80 / 0.721 / 18.47 / 4.14 | 3895 / 1923 | -; - |
| baseline | 20 | 21.1 | 5.2 / 5.3 / 5.7 | 13.60 / 0.230 / 14.43 / 12.07 | 16.23 / 0.152 / 13.00 / 13.93 | 5581 / 511 | 112; 114 |

Reproduction: the audit re-ran all 21 methods on the corpus and the 19 that have holdout results; every line is
identical to `harness-corpus.out` / `harness-holdout.out`. For the ten methods of the audit list, the 980 per-image
scores and payloads are identical to the files the lab left in `bench/out`. Eight images (four corpus, four holdout)
of `s149-n12x8`, `f265-n12x8` and `pcm170-n10x7-q4` were encoded again without the disk cache: 24 of 24 payloads
equal the recorded ones (144, 475 and 141 ms per encode).

What the table says about the design choices:

- **Node grid.** At the same payload a finer grid helps a little and costs recalc: s129 9x6 → 10x7 → 12x8 is
  6.58 → 6.57 → 6.50 on the corpus (8.57 → 8.42 → 8.31 holdout) for 1.41 → 1.75 → 2.29 ms (9x6 and 12x8 recorded). At 265 bits the 12x8 grid is
  worth 0.20 (holdout 0.34).
- **Renderer.** At 12x8 blobs score the same as cells on the corpus (6.29 against 6.28) and 0.07 worse on the holdout
  (8.10 against 8.03); at 8x6 they are 0.11 worse on the corpus (7.02 against 6.91; holdout 9.03 against 8.96). They
  need 19% more recalc at 12x8 (2.90 against 2.44 ms) and no filter.
- **Chroma stays coarse.** The critic's chroma-only error (Oklab a,b distance ×100 at 16 px) goes from 2.33 at 96
  bits to 2.12 at 265 bits on the corpus (holdout 2.20 → 1.98); a 16 px WebP has 1.77. Nearly all added bits go to
  luma. On a contact sheet the placeholders look like tinted greyscale: coloured objects (hats, parrots) lose
  their colour at every rung.

## Decode exactness

Scripts and outputs are in `bench/lab/verify/tchigh-report/` (`exact.mjs`, `render.mjs`, `where.mjs`).

**Field extraction (exact integers).** Each field expression of the stylesheet is evaluated in Chromium through a
registered `<number>` custom property (`--rK: --FK(attr(l type(*)))`) and read back with `getComputedStyle`. Payloads
per config: all-zero, all-max, every combination of words at minimum and maximum, each field alone at its maximum,
each field alone at zero with everything else at maximum, 300 random payloads, and the 98 corpus + holdout payloads
the harness recorded.

| config | carrier | payloads | field values compared | mismatches | largest word tested |
|---|---|---|---|---|---|
| s96-n8x6 | sorted, 2 | 523 | 21,966 | 0 | 902,961,561,599,999 |
| s103-n10x7 | sorted, 2 | 533 | 24,518 | 0 | 8,707,129,343,999,999 |
| s129-n10x7 | sorted, 3 | 572 | 33,748 | 0 | 94,036,996,915,199 |
| s149-n12x8 | sorted, 3 | 594 | 38,610 | 0 | 8,886,496,208,486,399 |
| s149-n12x8-blobs | sorted, 3 | 594 | 38,610 | 0 | 8,886,496,208,486,399 |
| f199-n12x8 | function, 4 | 657 | 55,188 | 0 | 980,995,276,799,999 |
| f265-n12x8 | function, 5 | 729 | 73,629 | 0 | 8,996,976,788,373,503 |
| pcm126-n8x6-q4 | function, 3 | 574 | 32,144 | 0 | 4,503,599,627,370,495 |
| pcm170-n10x7-q4 | function, 4 | 648 | 50,544 | 0 | 4,503,599,627,370,495 |
| pcm211-n10x7-q6 | function, 5 | 664 | 51,792 | 0 | 4,184,623,143,714,815 |

The split words themselves (decoded word minus expected word, computed in CSS) are 0 for every payload. Two limits of
this check: for the function carrier the test calls are written into the test stylesheet with the same arguments
(the attribute path is covered by the render checks below), and for the pcm node fields the place value is written as
one literal where the stylesheet multiplies `var(--p)*q^k` at run time.

**The sorted split on raw lists.**

- Two numbers: `min`/`max` do not care about the order, so `B,A` decodes like `A,B`. Exact up to 2^53.
- Three numbers: `clamp(a,b,c)` is `max(a, min(b,c))`. Four of the six orders give the right middle word; the two
  orders that start with the largest number (`C,A,B` and `C,B,A`) return `C` as the middle word and decode garbage.
  The encoder only emits ascending lists.
- Equal words (`5,5`, `5,5,7`, `5,7,7`, `5,5,5`) split to the ascending order as expected. They cannot occur in a
  valid payload because the word ranges do not overlap.
- A three-number stylesheet given two or four numbers paints nothing (`clamp()` needs exactly three). A two-number
  stylesheet given one or more than two numbers still paints, using the smallest and the largest.

**Node colours (filter off).** With `filter:none`, the pixel in the middle of every cell against
`0.8·decoded colour + 0.2·white`, the 9 cells configs of the audit list, edge + 100 random + 98 recorded payloads
each: mean channel difference 0.23 to 0.39 of 255, maximum 1.12. This covers unpacking, dequantisation, both 1-D transforms and the Oklab conversion.

**Full render against `codec.render()`** (192x128 and 128x192, mean / max channel difference of 255, share of
channel values off by more than 4):

| config | edge payloads | random | corpus payloads | holdout payloads |
|---|---|---|---|---|
| s96-n8x6 | 0.87 / 11.8 / 2.0% | 1.13 / 13.6 / 3.3% | 1.00 / 11.9 / 1.7% | 1.20 / 13.8 / 3.4% |
| s149-n12x8 | 1.04 / 18.4 / 3.4% | 1.30 / 16.7 / 4.2% | 1.00 / 12.9 / 1.7% | 1.26 / 14.5 / 3.7% |
| s149-n12x8-blobs | 0.57 / 6.4 / 0.03% | 0.73 / 5.9 / 0.01% | 0.80 / 6.1 / 0.02% | 0.80 / 6.3 / 0.02% |
| f265-n12x8 | 1.32 / 16.9 / 5.6% | 1.55 / 17.4 / 7.0% | 1.16 / 15.1 / 2.7% | 1.43 / 15.6 / 5.2% |
| pcm170-n10x7-q4 | 0.34 / 5.8 / 0.02% | 0.89 / 11.2 / 1.7% | 1.32 / 13.5 / 3.9% | 1.59 / 16.3 / 6.8% |

So the arithmetic is exact, and the blob renderer matches its model as well as tclow's does, but the JS model of
"hard cells + SVG blur" is only an approximation of what Chromium paints: 2 to 7% of channel values are off by more
than 4 at 192 px. At the harness size (384x256) the mean drops to 0.74 to 1.02 and the maximum to 7.9 to 9.5;
it is only slightly higher in the outer half-cell band (0.87 to 1.09) than in the interior (0.71 to 0.99)
(`where.out`). The cause was not isolated (blur implementation or tile seams). This does not affect the reported
scores, which are measured on the real render; it means the encoder optimises against a slightly wrong picture.

## Robustness: what the attribute content can do

`bench/lab/verify/tchigh-report/inject.mjs`, Chromium 158, all network requests intercepted.

| attribute value | function carrier (`f…`, `pcm…`) | sorted carrier (`s…`) |
|---|---|---|
| `red` | element painted red (checked with the filter off) | nothing |
| `linear-gradient(…)` | gradient becomes the background image (in the first tile) | nothing |
| `--other()` (another `@function` on the page) | called, its result painted | nothing |
| `linear-gradient(var(--secret),var(--secret))` | the page's custom property is read and painted | nothing |
| `attr(alt type(*))` | another attribute is read and used as background | nothing |
| one extra number / argument | `--q(words…, 7)` overrides the first internal parameter: wrong colours | three-number sheet: nothing; two-number sheet: wrong colours |
| `url(…)`, `url('…')`, `image-set('…' 1x)`, `image('…')` | nothing painted, no request | nothing |
| valid payload, then `,url(…)` | nothing painted, no request | nothing |
| `red;position:fixed`, `red !important`, unbalanced brackets | nothing | nothing |
| words that are negative, fractional, 1e30, or `calc()` | wrong colours, no error | wrong colours, no error |

With the function carrier the `l` attribute is CSS source for the element's `background`. If attribute values can
come from users (comment HTML, imported feeds, a CMS field), they can paint arbitrary colours and gradients on the
element, run any custom function the page defines and copy custom-property or attribute values into the background.
Chromium refuses URLs that come out of `attr()`, so there was no way to make it fetch anything, and the value cannot
escape the declaration. This was checked in Chromium 158 only. The sorted carrier passes the attribute as an
argument that is only used inside `min()`, `clamp()` and `max()`, so anything that is not a list of numbers produces
no background at all. The pcm variants and everything above 149 bits currently exist only with the function carrier.

## Wire cost and the combined frontier

`bun bench/lab/tchigh/frontier.mjs` runs the critic's `wire.mjs` for all tchigh methods next to the critic's method
list and writes `frontier.json` (every row with dE, ssim, raw / br11 / br5 / gz9 bytes, stylesheet size, and the
frontier lists for dE and ssim against each cost, over all methods and over bare-`<img>` methods) plus the full
tables in `wire-corpus.out` and `wire-holdout.out`.

dE frontier against brotli-11 bytes per image, upper part (corpus; `[w]` = needs a wrapper element; the n10x7
variants s149-n10x7 and f199-n10x7 are also on it and left out here):

| wire B | dE | method | holdout: wire B, dE |
|---|---|---|---|
| 10.3 | 8.05 | tclow-dct-d16 | 10.7, 10.39 |
| 10.3 | 8.03 | critic-prog-p16-l00 | 10.3, 10.34 |
| 15.8 | 7.46 | font2-n14 [w] | 18.0, 9.40 (not on the holdout frontier) |
| 17.3 | 6.99 | **tchigh-s96-n8x6** | 16.8, 9.05 |
| 18.1 | 6.85 | **tchigh-s103-n10x7** | 17.9, 8.79 |
| 22.4 | 6.50 | **tchigh-s129-n12x8** | 22.1, 8.31 |
| 25.0 | 6.28 | **tchigh-s149-n12x8** | 25.0, 8.03 |
| 32.4 | 5.91 | **tchigh-f199-n12x8** | 32.0, 7.56 |
| 41.3 | 5.60 | **tchigh-f265-n12x8** | 40.9, 7.18 |
| 46.0 | 5.50 | font2-n48 [w] | 47.4, 6.80 |
| 49.4 | 5.47 | **tchigh-f318-n12x8** | 48.7, 7.03 (bare-img frontier only: font2-n48 is better and cheaper) |
| 79.1 | 5.07 | WebP 16 px data URI | 90.0, 6.23 |
| 82.6 | 4.49 | font2-n96 [w] | 84.1, 5.49 |

- **The gap.** The critic found no efficient bare-img method between 10 and 23 wire bytes. tchigh fills it from 17
  bytes up: 6.99 at 17.3 B, 6.85 at 18.1 B, 6.50 at 22.4 B (holdout 9.05 / 8.79 / 8.31). Between 10.3 and 17 bytes
  there is still nothing built for a bare `<img>` that beats tclow-d16 (lumagrid-6x4-84b: 7.99 at 16.5 B). The
  generator can go there: a model-side estimate (no browser, corpus only, `gap.out`; the model predicts the harness
  score of s96 as 7.00 against 6.99) gives about 7.24 at 15.8 B for two numbers of 12 + 13 digits, 7.53 at 13.8 B
  for 10 + 11 and 7.66 at 12.5 B for 9 + 10. These rungs were not built or run in the harness.
- **Against font2 (wrapper) at equal brotli-11 bytes.** At 24 bytes tchigh is ahead: s149-n12x8 6.28 / holdout 8.03
  at 25.0 B against font2-n24 6.65 / 8.47 at 23.7 B (24.8 on the holdout), and s129-n12x8 6.50 / 8.31 at 22.4 B. At
  46 bytes the font is ahead on the holdout: font2-n48 5.50 / 6.80 at 46.0 B against f265-n12x8 5.60 / 7.18 at
  41.3 B and f318-n12x8 5.47 / 7.03 at 49.4 B.
- **The compressor matters.** Decimal digits compress worse than the font's 64-symbol strings under weaker
  compressors: tchigh costs 1.24 to 1.44 brotli-11 bytes per information byte, and s149 goes from 25.0 B (br11) to
  30.4 B (br5) and 35.8 B (gzip-9), while font2-n24 goes from 23.7 to 24.3 and 26.0. Under gzip-9 font2-n24 (6.65 at
  26.0 B) beats every tchigh rung of similar cost (s103-n10x7 6.85 at 25.3 B; s129 needs 31.6 B), and font2-n48
  (50.0 B) beats f265 (59.5 B) on both sets. With on-the-fly brotli-5 the two families are about level at 24 to 27 B.
- **Against lumagrid at equal wire bytes** tchigh wins everywhere, on both sets: 6.99 against 7.99 at 17 B
  (holdout 9.05 against 10.25), 6.50 against 7.55 at 21 to 22 B (8.31 against 9.30), 5.91 against 6.48 at 32 to 33 B
  (7.56 against 8.39), 5.60 against 6.31 at 40 to 41 B (7.18 against 7.72).
- **ssim** tells the same story; pcm170 and pcm222 additionally sit on the ssim frontier (0.654 at 28.8 B, 0.699 at
  36.3 B).
- **By raw markup bytes** tchigh is not competitive with the font (font2-n24: 29 raw bytes for 6.65; s129: 46 raw
  bytes for 6.50). Its case rests on compressed transfer and on not needing a wrapper.

## Cost: where the time and the bytes go

`bench/lab/verify/tchigh-report/cost.mjs` (200 elements, CDP `RecalcStyleDuration`, best of 5, random payloads; µs
per element). The generator's debug variants separate the stages: `noresult` evaluates the outer function with all
its typed parameters but returns a constant; `constnodes` adds the strip calls with constant colours.

| config | fields | unpack + dequantise (outer parameters) | strip calls: vertical transform, half-sums, gradient layers | per-node colours | total |
|---|---|---|---|---|---|
| s96-n8x6 | 42 | 283 | 583 | 255 | 1121 |
| s129-n10x7 | 59 | 374 | 1011 | 473 | 1858 |
| s149-n12x8 | 65 | 445 | 1383 | 506 | 2335 |
| f265-n12x8 | 101 | 593 | 1837 | 786 | 3216 |
| pcm126-n8x6-q4 | 56 | 54 | 131 | 436 | 622 |
| pcm170-n10x7-q4 | 78 | 56 | 156 | 637 | 849 |

- Typed default parameters are evaluated whether or not the result uses them (`noresult` costs almost as much as
  using every value once: 283 against 301 µs for s96), 6 to 7 µs per field.
- More than half of a DCT decoder's recalc is the strip function: each of the `ny` calls evaluates about
  `nx + 2` typed sums for the vertical transform and `nx` half-sums for the mirror trick. That is about 100 (8x6) to 230 (12x8, 265 bits) µs
  per row and grows with rows × columns, which is why 12x8 costs 2.4 to 3.2 ms.
- pcm has no transform, so 75% of its time is the per-node expression itself (9 µs per node: one
  `mod(round())` on an untyped word plus the colour).
- The filter declaration does not change recalc (1109 against 1121 µs without it).
- Paint is not the problem: first frame 2.8 to 5.7 ms per element against 1.8 to 2.6 for the baseline in the same
  run (the baseline alone varied that much between the start and the end of the run), repaint 1.7 to 2.7 against
  1.3 to 1.6. lumagrid-8x6-180b needs 9.7 ms for the first frame.

Stylesheet bytes (raw / brotli of each part compressed alone):

| part | s96-n8x6 | s149-n12x8 | f265-n12x8 | pcm170-n10x7-q4 |
|---|---|---|---|---|
| outer parameters: one `mod(round())` + `tan()` curve per field | 4503 / 1033 | 7042 / 1491 | 11146 / 2163 | 642 / 238 |
| strip parameters: vertical transform, mirror half-sums | 1656 / 335 | 2887 / 503 | 3907 / 610 | 180 / 78 |
| strip result: gradient with one `oklab()` per node | 749 / 173 | 1444 / 253 | 1444 / 250 | 1357 / 225 |
| outer result: strip calls with cosine constants | 343 / 146 | 625 / 250 | 625 / 250 | 335 / 153 |
| rule incl. the SVG filter `data:` URL | 925 / 364 | 922 / 362 | 917 / 363 | 918 / 363 |
| whole stylesheet | 8176 / 1925 | 12920 / 2719 | 18039 / 3502 | 3432 / 914 |

Dequantisation is 54 to 62% of a DCT stylesheet: every coded cosine costs about 110 raw bytes (21 to 25 brotli) for
its place value, level count and four curve constants, and the number of coded cosines grows with the bit budget
(41 at 96 bits, 100 at 265). The filter costs about 300 B brotli in every cells stylesheet, a third of a pcm stylesheet.

## Is pcm the better engineering choice?

At equal dE (interpolating the DCT ladder s96 → s103 → s129 → s149 → f199 → f265; `rungs.out`):

| pcm rung | dE corpus / holdout | wire B br11 | DCT needs (corpus / holdout) | pcm overhead | stylesheet saved | total bytes smaller with pcm below |
|---|---|---|---|---|---|---|
| pcm126-n8x6-q4 | 7.03 / 8.87 | 22.5 | below the ladder (s96 is better at 17.3) / 17.6 | – / +4.3 B (25%) | ~1.1 kB | – / 270 images |
| pcm170-n10x7-q4 | 6.56 / 8.14 | 28.8 | 21.7 / 23.8 | +7.1 B (33%) / +4.6 B (19%) | ~1.5 to 1.7 kB | 218 / 379 images |
| pcm211-n10x7-q6 | 6.16 / 7.77 | 34.8 | 27.3 / 28.8 | +7.4 B (27%) / +4.8 B (17%) | ~1.9 to 2.0 kB | 260 / 423 images |
| pcm222-n12x8-q4 | 6.21 / 7.60 | 36.3 | 26.3 / 31.3 | +10.0 B (38%) / +4.5 B (14%) | ~1.8 to 2.1 kB | 182 / 472 images |

- In rate-distortion terms the transform wins clearly: pcm needs 14 to 38% more wire bytes per image for the same dE.
- In total cost pcm wins for ordinary pages. A first visit with fewer than about 200 (corpus) to 450 (holdout)
  placeholders downloads fewer bytes with pcm, and every placeholder costs 0.6 to 0.8 ms of recalc instead of
  1.7 to 2.8 ms (pcm170 0.82 ms against s129-n10x7 1.75 ms at the same corpus dE; pcm211 0.83 ms against the 2.4 to 2.8 ms of
  s149-n12x8 and f199-n12x8, between which its dE lies).
- pcm generalises better: its deficit is half as large on the holdout as on the corpus, and pcm170 equals s149-n10x7
  there (8.14 against 8.13).
- pcm's weak spot is banding. With four levels per node the critic's spurious-structure measure is 2.04 to 2.64 on
  the corpus against 1.32 to 1.75 for the DCT rungs, and dEBlur is worse at equal dE (pcm170 4.79 against s129 4.65;
  pcm222 has the better dE but the worse dEBlur than s149-n12x8: 6.21 / 4.61 against 6.28 / 4.39). Six levels
  (pcm211) bring the spurious-structure measure to 2.10.
- pcm exists only with the function carrier, so it has the attribute-as-code problem described above.

So: yes for a site that serves a normal number of placeholders per page and cares about main-thread time and about
the first-visit download; no for a page with many hundreds of placeholders, or where the attribute content is not
trusted.

## Which rungs are defensible

| rung | verdict |
|---|---|
| `s96-n8x6` (17.3 wire B, 6.99 / 9.05, 1.1 ms, 1.9 kB) | The strongest step in the whole ladder: 1.06 dE (holdout 1.34) better than tclow-d16 for 7 more wire bytes and 0.2 ms. Inert attribute. Recommended as the entry rung. |
| `s103-n10x7` (18.1 B, 6.85 / 8.79, 1.5 ms) | 0.14 (holdout 0.26) better than s96 for 0.8 B and 0.4 ms. Reasonable alternative to s96, not both. |
| `s129-n10x7` (22.7 B, 6.57 / 8.42, 1.75 ms, 2.4 kB) | Middle rung. Level with font2-n24 under brotli-11 without a wrapper; behind it under gzip. The 12x8 variant buys 0.07 (holdout 0.11) for 0.5 ms more (recorded). |
| `s149-n12x8` (25.0 B, 6.28 / 8.03, 2.4 ms, 2.7 kB) | Best rung that keeps the attribute inert. `s149-n10x7` (6.35 / 8.13, recorded 2.1 ms) is the cheaper version. |
| `s149-n12x8-blobs` | Only if a constant `data:` URL filter is unacceptable: same corpus score, 0.07 worse on the holdout, 20% more recalc. |
| `pcm170-n10x7-q4`, `pcm211-n10x7-q6` | The practical choice at 29 to 35 wire bytes when attribute content is trusted: a third of the stylesheet and of the recalc. Prefer q6 for less banding. |
| `f199-n12x8` (32.4 B, 5.91 / 7.56, 2.8 ms, 3.1 kB) | Beats lumagrid-8x6-180b by 0.57 (holdout 0.83) at the same wire bytes. Defensible for a few hero images; 2.8 ms each is too much for a gallery. |
| `f265-n12x8` (41.3 B, 5.60 / 7.18, 3.1 ms, 3.5 kB) | Weak: 0.31 dE for 9 more wire bytes, and font2-n48 is 0.10 (holdout 0.38) better for 5 to 7 bytes more (and cheaper under gzip). Only where a wrapper is impossible. |
| `f318-n12x8` (49.4 B, 5.47 / 7.03, recorded 3.4 ms) | Not defensible when a wrapper is allowed (font2-n48: 5.50 / 6.80 at 46 B); 0.13 dE for 8 bytes over f265. |
| `pcm126-n8x6-q4` | Dominated on the corpus by s96 (better dE, 5 fewer wire bytes); its only argument is the 0.9 kB stylesheet. |

The DCT rungs cost 10 to 28 times the baseline's style recalc, the pcm rungs 6 to 7 times. Thirty `f265` placeholders are about 95 ms of style
recalculation on this machine before anything is painted; thirty `s96` about 33 ms; thirty `pcm170` about 25 ms;
thirty baseline placeholders 3.5 ms.

## Limits

- Chromium 158 only. Needs `@function` with typed default parameters and `attr(l type(*))`; other engines were not
  tested.
- Chroma is four cosines per channel at every rung (see Results); pictures with distinct coloured regions come out
  as tinted greyscale.
- The rule sets `background`, `background-size`, `background-repeat` and (cells) `filter` on every element that has
  an `l` attribute. `l` is not a conforming attribute name; `data-l` would cost 5 raw bytes (the generator's `attr`
  option, not run here). A page that already uses `filter` on images conflicts with the cells renderer.
- The cells renderer depends on a `data:` URL inside `filter`. A content security policy that blocks `data:` there
  would leave unblurred translucent cells (*inferred*, not tested).
- Images with transparency: the placeholder stays visible behind the loaded image, as with any background
  placeholder (measured). With the cells filter, partly transparent pixels of the image are treated as placeholder
  and blurred (*inferred* from the filter, not measured separately).
- The sorted carrier stops at three numbers (149 bits) and a three-number list in an order starting with its
  largest number decodes wrongly; the function carrier treats the attribute as CSS.
- The encoder optimises the harness metric against a JS model that matches the blob renderer closely and the cells
  renderer only approximately (see Decode exactness).
- The payload is decimal: its wire cost depends on the compressor (brotli-11 → gzip-9 adds about 40%).
- Timings are from a shared 4-CPU machine with software raster; the recalc numbers repeated within 6% of the lab's
  recorded ones (pcm211: 12%), the paint numbers are noisy.

## Files

- `gen.mjs`: generator (`build(cfg)`): allocation, packing, JS model, encoder, CSS emission, both renderers.
- `lib.mjs`: cell kernels, quantiser training, `allocate`, `packWords` (on top of `../tclow/lib.mjs`).
- `configs.mjs`, `method.mjs`, `emit-methods.mjs`: named configs and harness glue.
- `eval.mjs`, `sweep.mjs`: model-side scoring. `fuzz.mjs`, `fuzz-nodes.mjs`: CSS against the JS model.
- `perf.mjs`, `perfcfg.mjs`, `probes/`: recalc and paint cost, decoder-form probes.
- `harness-corpus.out`, `harness-holdout.out`, `ref-holdout.out`, `perf-1/2/3.out`: the lab's raw outputs.
- `frontier.mjs`, `frontier.json`, `wire-corpus.out`, `wire-holdout.out`: wire cost and frontier (audit).
- `bench/lab/verify/tchigh-report/`: the audit's scripts and outputs.
