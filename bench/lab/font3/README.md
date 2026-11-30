# font3: the font decoder, taken further

Follow-up to the font-as-decoder track of the LQIP study (`bench/lab/font2`, `bench/FINDINGS.md`). Three questions:

1. Can the font decoder be more efficient than the shipped 20-bit `--lqip` format?
2. Do a larger blur and a codebook trained for smoothness fix the mosaic look the judges marked it down for?
3. Can the CSS blur filter be dropped by letting a COLRv1 font paint its own gradients?

Everything was rendered in Chromium 158 through the bench harness, on the 48 tuning photos and the 50 held-out ones.
Nothing in `src/` was changed. The illustrated version is at https://claude.ai/artifact/QbDLc6aUPM8PRhf9RJo22R (private to the repository owner unless shared).

## Answers

**1. More efficient than the shipped format: in quality per byte and in main-thread work, yes. In total bytes and in raster work, no.**

| | shipped `--lqip` | font decoder, smallest tier (`font2-n4`) |
| --- | --- | --- |
| markup per image | `style="--lqip:174436"` on the `<img>` | `b="iW.M"` on the wrapper |
| characters per image | 6 digits | 4.1 on average (4 for a 3:2 photo) |
| bytes per image, raw / brotli | 22.1 / 5.2 | 9.1 / 5.5 (5.8 if the wrapper has to be added) |
| stylesheet, brotli | 511 B | 1,923 B |
| dE, tuning / held-out | 13.60 / 16.23 | 9.62 / 12.24 |
| blind score, same line-up (0–10) | 1.5 | 7.0 |
| main thread per image (style + layout + paint) | 467 µs | 81 µs |
| raster CPU per image, software raster | 3.0 ms | 8 to 10 ms |

- Four characters cost 0.3 bytes more per image on the wire than the shipped number and were scored 7.0 against 1.5 on average by the two judges of that line-up (6.5 and 7.5 against 1.5 and 1.5). The shipped format with the study's better encoder scored 2.5.
- The 4- and 6-character tiers of the study are the same payload for a 3:2 photo; they only differ at other aspect ratios (5.4 characters on average for `font2-n6`).
- The font stylesheet is 1.4 kB larger, once. On bytes alone the font never breaks even with the shipped format.
- Main-thread work is about a fifth of the shipped decoder's. It is not repeated when an ancestor's custom property changes (measured in the study: 8 to 11 ms against 109 to 144 ms for 200 placeholders).
- The blur filter is the cost. In software raster the 4-character tier takes about three times the shipped decoder's raster CPU (2.5 and 3.4 times in two runs), because the blur radius grows as the cells get larger. At 24 characters it is 1.8 times. There is no GPU here, so this may not transfer to a phone.
- The conditions from the study still apply: a wrapper element with a definite width, a `data:` font, and a placeholder that can miss the first frame.

**2. A codebook trained for smoothness helps where it was aimed, but the larger blur does not.**

- With a 2x2 patch, blur 1.0 cell and the new codebook (`s22`), the 24-character tier was ranked above the study's font decoder by all three judges (7.2 against 6.8) and half a point below the 16 px WebP (7.7). Its cleanliness sub-score rose from 5.8 to 7.0; measured spurious texture fell by 11 to 14% and colour error by 13 to 20%.
- The literal version of the idea, the 3x2 patch at blur 1.2 with a smoothness-trained codebook (`s32`), was ranked below the study's decoder at every size (5.3 against 6.8 at 24 characters). Judges called it clean but too soft, and it adds pink and teal casts on near-white photos.
- Below 24 characters the result is not stable. At 6 characters `s22` was scored 6.7 against 4.7 in one line-up and 6.5 against 7.25 in another. At 12 characters the study's decoder won clearly (8.2 against 6.7 to 6.8). At 4 characters it also won (7.0 against 6.0). The same renders of the study's smallest tier were scored 4.7 in one line-up and 7.0 to 7.25 in the other, so differences of this size are inside the noise.
- So: use the study's codebook up to about 12 characters, and the smooth 2x2 codebook at 24.

**3. A filter-free COLRv1 font works, and is not worth using.**

- It renders exactly: every cell is an interpolation node, and glyph masks are shaped so that ordinary source-over text painting gives a bilinear interpolation. Chromium matches the numeric model to 1 to 2 levels in 255.
- It is much slower, not faster. Software raster takes 85 ms per placeholder against 5.4 ms for the blur font. Compositing inside the glyphs accounts for most of it, but even a plain solid COLRv1 cell costs as much as the whole blur decoder.
- It looked no better: 5.8 at 24 characters (bilinear creases and streaks), 3.7 at 6.

## What was built

- **One encoder and trainer for any linear renderer** (`core.py`). Both renderers are linear in the cell colours, so the same code covers them. The loss is quadratic in an opponent space of the sRGB values: pixel error with chroma weighted up, plus the error of the picture's pixel differences against those of a blurred source. The second term is the smoothness term; it charges for edges the source does not have.
- **Codebook training through the renderer.** k-means on gamut-constrained least-squares cells, then Lloyd iterations where all 90 codewords are re-solved jointly by least squares on the same loss.
- **A perceptual second pass in the encoder** (`refine_oklab`): ICM on summed Oklab distances. On the same codebook it lowers dE, colour error and spurious texture together (7.54 / 2.29 / 1.09 to 7.22 / 2.19 / 0.93 at 24 characters, measured on the model render).
- **The nodes font** (`mkfont.py`, `nodescss.mjs`): COLRv1, no CSS filter. The header of `mkfont.py` derives the four mask quadrants and the two exceptions for patches taller than one row.

Two things worth knowing if the nodes font is ever revisited:

- Skia culls text against the font-wide bounding box in `head`, not against COLR clip boxes. Without a dummy outline spanning everything a glyph can paint, whole lines and raster-tile edges go missing.
- `hmtx` side bearings must match the outline's `xMin`, or FreeType shifts the outline and a glyph cannot bleed left of its origin.

## Measurements

Blind scores are from Opus judges who saw lettered columns only (`judged/`). A score only means something inside its line-up: the study's 12-character font decoder got 8.2 in the small line-up and 4.5 in the medium one, from the same renders.

Small line-up, 3 judges:

| method | chars | brotli B | score | colour | structure | cleanliness |
| --- | --- | --- | --- | --- | --- | --- |
| font2-n12 (study) | 9.8 | 11.0 | 8.17 | 8.50 | 8.50 | 7.17 |
| font3-s32-n12 | 9.8 | 10.5 | 6.83 | 7.17 | 7.00 | 6.33 |
| font3-g11-n12 (filter-free) | 11.7 | 12.4 | 6.83 | 7.33 | 7.33 | 5.50 |
| font3-s22-n12 | 12.6 | 13.8 | 6.67 | 6.83 | 6.17 | 8.00 |
| font3-s22-n6 | 6.0 | 7.1 | 6.67 | 6.83 | 6.17 | 8.00 |
| colour-s96 (two numbers, bare img) | – | 17.3 | 5.83 | 6.17 | 6.33 | 5.33 |
| font3-s32-n6 | 5.4 | 7.5 | 5.17 | 5.00 | 5.33 | 6.00 |
| font2-n6 (study) | 5.4 | 7.0 | 4.67 | 4.33 | 5.00 | 7.17 |
| font3-g11-n6 (filter-free) | 5.6 | 7.0 | 3.67 | 5.00 | 3.00 | 3.50 |
| one number, 16 digits | – | 10.3 | 3.17 | 4.00 | 3.83 | 2.00 |
| shipped, new encoder | – | 4.6 | 2.17 | 2.00 | 2.67 | 3.67 |
| shipped | – | 5.2 | 1.17 | 1.17 | 1.50 | 3.00 |

Medium line-up, 3 judges:

| method | chars | brotli B | score | colour | structure | cleanliness |
| --- | --- | --- | --- | --- | --- | --- |
| 16 px WebP data URI | – | 79.1 | 7.67 | 7.83 | 8.33 | 6.67 |
| font3-s22-n24 | 24.6 | 23.9 | 7.17 | 7.17 | 7.17 | 7.00 |
| font2-n24 (study) | 24.1 | 23.7 | 6.83 | 6.33 | 7.83 | 5.83 |
| font3-t32-n24 (smooth codebook, blur 0.85) | 24.1 | 23.4 | 6.33 | 5.83 | 7.67 | 5.17 |
| font3-g11-n24 (filter-free) | 23.1 | 21.5 | 5.83 | 5.83 | 6.67 | 4.67 |
| colour-s149 (three numbers) | – | 25.1 | 5.67 | 6.00 | 5.50 | 4.67 |
| font3-s32-n24 | 24.1 | 22.4 | 5.33 | 5.67 | 4.83 | 7.17 |
| font3-g21-n24 (filter-free) | 20.6 | 19.3 | 4.67 | 5.50 | 5.83 | 3.17 |
| font2-n12 (study) | 9.8 | 11.0 | 4.50 | 4.67 | 4.17 | 6.67 |
| 4x3 colour grid | – | 26.0 | 4.17 | 4.83 | 3.50 | 5.83 |
| colour-s96 | – | 17.3 | 3.50 | 4.00 | 3.50 | 4.83 |
| one number, 16 digits | – | 10.3 | 2.00 | 2.33 | 2.50 | 2.17 |

Tiny line-up (equal bytes), 2 judges:

| method | chars | brotli B | score | colour | structure | cleanliness |
| --- | --- | --- | --- | --- | --- | --- |
| font2-n6 (study) | 5.4 | 7.0 | 7.25 | 7.50 | 7.25 | 7.75 |
| font2-n4 (study) | 4.1 | 5.5 | 7.00 | 7.25 | 7.00 | 7.50 |
| font3-s22-n6 | 6.0 | 7.1 | 6.50 | 6.75 | 6.75 | 6.25 |
| font3-s22-n4 | 4.5 | 6.4 | 6.00 | 6.00 | 5.75 | 7.50 |
| font3-s32-n4 | 4.1 | 5.6 | 4.75 | 4.25 | 4.75 | 6.75 |
| one number, 16 digits | – | 10.3 | 4.00 | 5.75 | 4.50 | 2.25 |
| shipped, new encoder | – | 4.6 | 2.50 | 2.00 | 3.00 | 3.00 |
| shipped | – | 5.2 | 1.50 | 1.25 | 2.00 | 2.50 |

Metrics on the real renders (`python3 bench/lab/font3/table.py <ids>`; chroma, cast, spur as defined in `bench/lab/critic/metrics.mjs`, lower is better; sat is 1 for the source):

| method | dE tuning / held-out | chroma | cast | sat | spur |
| --- | --- | --- | --- | --- | --- |
| font2-n24 (study) | 6.65 / 8.47 | 2.35 / 2.22 | 1.02 / 1.01 | 0.75 / 0.72 | 1.26 / 1.62 |
| font3-t32-n24 | 6.83 / 8.38 | 2.33 / 2.14 | 1.13 / 0.99 | 0.76 / 0.75 | 1.50 / 1.76 |
| font3-s32-n24 | 7.46 / 9.42 | 2.13 / 1.97 | 0.86 / 0.74 | 0.80 / 0.80 | 0.80 / 0.97 |
| font3-s22-n24 | 7.13 / 8.97 | 2.04 / 1.77 | 0.71 / 0.63 | 0.82 / 0.82 | 1.12 / 1.39 |
| font3-g11-n24 | 7.54 / 9.90 | 1.88 / 1.72 | 0.53 / 0.42 | 0.88 / 0.89 | 1.15 / 1.59 |
| 16 px WebP | 5.07 / 6.23 | 1.77 / 1.70 | 0.28 / 0.30 | 0.96 / 0.95 | 1.53 / 2.46 |

Page-load cost, 200 placeholders at 300x200 with a different payload each, thread CPU over a flat-colour page, median of 4 or 5 (`bench/lab/verify/perf/bench1.mjs`):

| method | main thread µs per image | raster CPU ms per image | frame ms per image |
| --- | --- | --- | --- |
| shipped | 467 | 3.00 | 3.36 |
| font2-n24 | 103 | 5.27 | 2.75 |
| font3-s22-n24 | 104 | 6.00 | 3.15 |
| font2-n6 (first run; same payloads as n4 on this page) | 100 | 7.84 | 3.95 |
| font2-n4 (second run) | 81 | 10.15 | 5.20 |
| font3-s22-n4 | 94 | 11.06 | 5.69 |
| colour-s96 (two numbers) | 1,164 | 4.01 | 4.20 |
| 16 px WebP | 45 | 0.24 | 0.08 |

- The study's audit measured 2.1 ms raster for font2-n24 with the same script; here it is 5.3 ms in two separate runs, with the shipped decoder at 3.0 against 3.5. I could not explain the difference. The main-thread numbers agree.
- Raster cost of the nodes font by glyph construction, 100 placeholders of 24 characters (`p02-raster.mjs`): blur font 5.36 ms; COLRv1 solid cells 5.37; one linear gradient per cell 7.30; exact masks with one series term 46.9; with four terms 85.1.

## Limits

- Chromium 158 only, software raster only. COLRv1 is in Chrome 98+ and Firefox 107+; I could not confirm Safari.
- Two or three judges per line-up, 24 photos each. Differences under about one point between two font variants did not hold across line-ups.
- The `s32` codebook's casts come from the chroma weight of 4 in training. A lower weight was not judged.
- Encoding is the Python lab encoder: 6 to 12 ms per image for the quadratic pass, 0.13 to 0.32 s with the second pass. The harness methods read pre-encoded payloads from `methods/*.json`, which also hold the frozen palettes, codebooks and fonts.

## Not tried

- Rastering the blurred text at a low resolution and scaling it up, which would remove most of the blur cost of the small tiers.
- Position-dependent glyphs through GSUB, for example a first character that sets a base colour.
- A codebook between the two: the study's training loss with the 2x2 patch.

## Reproduce

```bash
bench/lab/font3/fetch-train.sh
```

```bash
bun bench/lab/font3/export-targets.mjs
```

```bash
bench/lab/font3/books.sh
```

```bash
bun bench/run.mjs lab-font3-s22-n24 --corpus holdout --sheet
```

Python needs `numpy`, `pillow`, `fonttools` and `brotli`.

- `core.py`: layouts, bases, loss, encoder, trainer, palette quantisation.
- `train.py`, `evalbook.py`, `build.py`: train a codebook, score it on the model, freeze it into a decoder and encode both image sets.
- `mkfont.py`, `nodescss.mjs`: the COLRv1 nodes font and its stylesheet. `v01_check.py` compares Chromium with the model; `p02-raster.mjs` times it.
- `method.mjs`: harness shim (`bench/methods/lab-font3-*.mjs`).
- `e01_oracle.py`: what each renderer can do with unquantised colours.
- `blind.mjs`, `judged/`: blind sheets, the key, the judges' answers, `collect.py`, wire and cost numbers.
- `report-sheets.mjs`, `report/`: the labelled sheets and the page of the write-up.
