# chroma: can the one-number codec (tclow) get its colour back at 12-20 bytes?

Prototype task. Everything is measured in Chromium 158 through the harness unless marked "model side" (the JS model
of the decoder; it agreed with the harness to 0.01 dE on every method run both ways). Tuned on the corpus only; every
`lab-chroma-*` method was run on the holdout exactly once.

## Short answer

- A **small, real improvement exists at 16-20 B**: chroma-from-luma (CfL), two 3-level slope fields (3.2 bits) and a
  `color-mix()` per blob. At 20 B it costs +0.01 dE on the corpus (+0.06 on the holdout) and removes 6% (4.5%) of
  the chroma error. It is visible on images where colour follows brightness (raspberries in a white cup, red wall
  behind white shoes, golden field) and invisible elsewhere.
- **Nothing is available at 12 B**, and at 14 B the trade is poor on the holdout (+0.15 dE, ssim -0.019 for -3.6%).
- **No candidate fixes multi-hue photos** (parrots, jellyfish, red bus). That needs 16-22 chroma coefficients (oracle
  below), which a 53-bit number cannot carry next to the luma.
- The "15-35% desaturation" is **not an encoder or gain problem**: an unquantised least-squares flat colour has the
  same saturation ratio (0.82). It is the mean of several hues. Any gain that restores the ratio raises chroma error.

## Results (harness, Chromium 158)

chroma / cast / sat are critic/metrics.mjs `measure()` on the saved renders (16 px). top12 = the 12 most colourful
corpus images.

Corpus (48 images):

| method | B | dE | ssim | chroma | cast | sat | top12 dE / chroma | css br |
|---|---|---|---|---|---|---|---|---|
| lab-tclow-dct-d8 | 12 | 9.34 | 0.336 | 2.74 | 0.90 | 0.81 | 11.56 / 4.51 | 767 |
| lab-tclow-dct-d10 | 14 | 8.86 | 0.367 | 2.69 | 0.93 | 0.82 | 10.93 / 4.46 | 894 |
| lab-chroma-d10-cfl-mix (= d10-cfl pixels) | 14 | 8.94 | 0.359 | 2.54 | 0.88 | 0.84 | 11.01 / 4.18 | 901 |
| lab-tclow-dct-d12 | 16 | 8.56 | 0.399 | 2.67 | 0.89 | 0.82 | 10.57 / 4.44 | 985 |
| lab-chroma-d12-cfl | 16 | 8.58 | 0.392 | 2.53 | 0.89 | 0.83 | 10.59 / 4.22 | 1042 |
| lab-tclow-dct-d16 | 20 | 8.05 | 0.447 | 2.62 | 0.92 | 0.83 | 9.98 / 4.30 | 1290 |
| lab-chroma-d16-cfl-mix (= d16-cfl pixels) | 20 | 8.06 | 0.437 | 2.47 | 0.90 | 0.84 | 9.96 / 4.05 | 1321 |
| lab-chroma-d16-w12 (allocation only) | 20 | 8.18 | 0.424 | 2.40 | 0.90 | 0.86 | 10.10 / 4.00 | 1297 |
| lab-chroma-d16-cfl-w12 | 20 | 8.13 | 0.431 | 2.31 | 0.88 | 0.87 | 9.95 / 3.78 | 1307 |
| lab-critic-prog-p16-l00 | 19.5 | 8.03 | 0.454 | 2.67 | 0.89 | 0.83 | 10.00 / 4.44 | 1332 |
| lab-critic-prog-p16v-l00 | 19.4 | 8.12 | 0.428 | 2.46 | 0.80 | 0.87 | 10.06 / 4.17 | 1320 |
| oracle-grid-4x3 (not CSS) | - | 8.42 | 0.358 | 1.78 | 0.15 | 0.93 | 10.13 / 3.07 | - |

Holdout (50 COCO images, one run per method):

| method | B | dE | ssim | chroma | cast | sat |
|---|---|---|---|---|---|---|
| lab-tclow-dct-d8 | 12 | 12.04 | 0.262 | 2.61 | 1.03 | 0.89 |
| lab-tclow-dct-d10 | 14 | 11.48 | 0.294 | 2.52 | 0.95 | 0.87 |
| lab-chroma-d10-cfl / -mix | 14 | 11.63 | 0.275 | 2.43 | 0.91 | 0.86 |
| lab-tclow-dct-d12 | 16 | 11.08 | 0.330 | 2.49 | 0.92 | 0.87 |
| lab-chroma-d12-cfl | 16 | 11.20 | 0.317 | 2.39 | 0.89 | 0.88 |
| lab-tclow-dct-d16 | 20 | 10.39 | 0.384 | 2.44 | 0.95 | 0.91 |
| lab-chroma-d16-cfl / -mix | 20 | 10.45 | 0.381 | 2.33 | 0.93 | 0.89 |
| lab-chroma-d16-w12 | 20 | 10.62 | 0.360 | 2.35 | 0.95 | 0.94 |
| lab-chroma-d16-cfl-w12 | 20 | 10.64 | 0.361 | 2.27 | 0.88 | 0.90 |
| lab-critic-prog-p16-l00 | 19.7 | 10.34 | 0.388 | 2.49 | 0.92 | 0.86 |
| lab-critic-prog-p16v-l00 | 19.4 | 10.62 | 0.353 | 2.33 | 0.66 | 0.91 |

The holdout is less kind than the corpus: the dE cost is 2-6x larger and the chroma gain is 55-75% of the corpus gain.
`d16-cfl-w12` beats `p16v` on the corpus (same dE, chroma 2.31 vs 2.46) but only matches its dE on the holdout
(10.64 vs 10.62, chroma 2.27 vs 2.33) and has a worse cast (0.88 vs 0.66).

12 bytes, model side only (no method built): d8 `w=4` 9.348 / 0.331 / chroma 2.68; `w=6` 9.475 / 2.63;
`cfl=[3,3]` 9.487 / 2.71; `w=12;cl=.5` 9.614 / 2.55. Nothing worth shipping (out/grid-dct-d8.txt).

Recalc (tclow perf.mjs, 200 placeholders, µs per element, same run, two repeats where given):

| | tclow | cfl, relative-colour form | cfl, color-mix form |
|---|---|---|---|
| d16 | 896-902 | 1344-1402 | 1033-1110 |
| d10 | 453 | 711 | 573 |
| d16-cfl-w12 (relative colour only) | 852-925 | 1604-1675 | not possible |

## What the candidates did

(a) **Encoder objective** (zero decoder change), model side at d10: `cl=0.5` (dE + 0.5 x chroma distance) 8.874 /
chroma 2.66 (base 8.865 / 2.69); `cl=2` 8.903 / 2.64. A saturation-matching term `sl=1`: sat 1.00 but dE 9.129,
chroma 3.14, cast 1.28. Dead: a flat-chroma decoder has nothing for the encoder to trade.

(b) **Chroma gain** (encoder unaware, model side, d10): gain 1.2 on the base chroma: sat 0.97, dE 8.935, chroma
2.82, cast 1.18; gain 1.4: sat 1.12, chroma 3.07, cast 1.67. Gain 1.5 on the spatial chroma deviation of a CfL
codec: sat 0.92, chroma 2.70 (from 2.58). Dead: sat goes up, every error metric gets worse. A per-image gain field
was not built, for the same reason.

(c) **Allocation** (chromaWeight / chromaPool): a straight line of about 0.07 dE per 0.1 chroma at d10 (w=6: 8.928 /
2.59; w=12: 9.109 / 2.51; w=20, pool 3: 9.436 / 2.42), cheaper at d16 (w=6: 8.061 / 2.50; w=12: 8.181 / 2.40).
Why it is weak, from oracle.mjs (d10 luma, chroma fitted unquantised by least squares):

| chroma model | params | dE | chroma | sat |
|---|---|---|---|---|
| flat | 0 | 8.98 | 2.76 | 0.82 |
| flat + b(0,1) | 1 | 8.85 | 2.56 | 0.85 |
| a,b x {(0,1),(1,0)} | 4 | 8.70 | 2.28 | 0.87 |
| 2x2 cosines | 6 | 8.65 | 2.18 | 0.89 |
| 3x3 cosines | 16 | 8.49 | 1.84 | 0.92 |
| 4x3 cosines | 22 | 8.44 | 1.74 | 0.92 |
| CfL on decoded L | 2 | 8.85 | 2.53 | 0.85 |
| CfL + b(0,1) | 3 | 8.71 | 2.30 | 0.87 |
| CfL + a,b x {(0,1),(1,0)} | 6 | 8.60 | 2.09 | 0.89 |
| per-image chroma axis x 2x2 field | 3 + angle | 8.66 | 2.22 | 0.88 |
| true chroma | all | 7.86 | 0.38 | 0.99 |

1. Chroma error is spread over many spatial frequencies: 4 perfect coefficients remove 17%, 22 remove 37%.
2. dE hides chroma behind luma: perfect chroma is worth 1.0 dE in total, 22 coefficients 0.54, and each of them
   costs luma bits that are worth more.
3. p16v also spent bits on 10/11-level chroma DC. Cast is mostly the L1 encoder choosing a median (unquantised LS
   mean: cast 0.03), not DC precision.

(d) **Chroma-from-luma**: blob a = A + sa x (L_blob - L_base), same for b; slopes are 3-level fields with weighted
Lloyd tables trained on the tclow training coefficients (sa about -0.10 / 0 / +0.06, sb -0.06 / +0.03 / +0.17).
The encoder adds the slope fields to the exact-model coordinate descent. Complements allocation at 53 bits
(w=12 alone 8.18 / 2.40; with CfL 8.13 / 2.31) and hurts at 26 bits. 5-level slopes are worse than 3-level
(d10: 9.04 vs 8.94 at equal chroma).

(e) **Two endpoint colours + color-mix driven by luma** is the same model as (d): mixing oklab(0 a0 b0) and
oklab(1 a1 b1) by the blob's L is exactly a = A + s x (L - Lref). It is built as the `cflForm: "mix"` decoder
(two typed `<color>` parameters per row, `color-mix(in oklab, e0, e1 calc(L*100%))` per blob): identical harness
scores, +15-27% recalc instead of +50-57% for the relative-colour form, +7 to +31 B brotli. It only works while no
chroma term varies along x. A third colour through a second mixing field is the "chroma axis x field" oracle row:
no better per parameter than free cosines, not built.

## Contact sheets (looked at)

- `sheet-corpus-d16.png` (harness renders: source | tclow-d16 | d16-cfl | d16-cfl-w12, 12 most colourful corpus
  images). d16-cfl-w12 is visibly better on 5 of 12: raspberries (red fruit, white cup instead of a brown smear),
  shoes (red wall), sunset field (golden instead of pink-brown), onion (purple), fjord (blue water). d16-cfl shows
  the same direction at about half strength (clear on raspberries and shoes). 6 are unchanged (single-hue images,
  jellyfish). Parrots get a mint tint in the highlights that is not in the source; the sunset gets a bluish dark
  tree line. Loss of luma detail is not noticeable at this size.
- `sheet-holdout-d16.png`: differences are subtler; clear on 2-3 of 12 (dark purple table under the bowl, deeper
  sky over white snow), neutral on the rest.
- `sheet-corpus-d10.png`: at 14 B the change is small and mixed (fjord gets bluer but loses the dark cliff).
- `out/sheet-model-d16-a.png`, `-b.png` (model side): adds an aggressive allocation (w=20, pool 3, 5-level slopes),
  which looks no better than w=12, and the 22-coefficient chroma oracle, the only column that shows the parrots'
  red and green or the orange jellyfish.

## Recommendation

Fold **CfL with 3-level slopes in the color-mix form** into the one-number codec for payloads of 12 digits and up
(config `d16-cfl-mix`; default chroma weight). Keep 8-10 digits as they are. Do not add a chroma gain, a saturation
term, or wider chroma DC. `chromaWeight: 12` on top is a judgement call: clearly better on the corpus sheet,
+0.25 dE and -0.02 ssim on the holdout, and it forces the slower relative-colour form.

## Not done

- Cross-browser: `color-mix()` and relative colour are widely available, but only Chromium 158 was run.
- prog (variable-length) packing with CfL: slopes would have to sit after the luma digits they depend on.
- Vertical-only chroma pool (u = 0) with a higher weight, which would keep the color-mix form.
- No wire-byte (brotli) measurement of the new payloads.

## Files

- `gen.mjs`: copy of bench/lab/tclow/gen.mjs plus `cfl`, `cflForm`, `cl`, `sl`, `decGain`. `configs.mjs`,
  `method.mjs`: harness glue for bench/methods/lab-chroma-*.mjs.
- `oracle.mjs` (chroma-model oracles), `ev.mjs` (model-side sweeps), `base.mjs`, `colour.mjs` (colour metrics from
  harness renders), `fuzz.mjs` (CSS vs model: mean 0.69-0.79, max 5.4-7.4 of 255 for every cfl decoder, same as
  tclow), `sheet.mjs`, `sheet-harness.mjs`, `info.mjs`, `probe-rcs.mjs`.
- `out/`: raw outputs (grids, oracle, harness colour tables, perf, layouts). `cache/`: encode cache, safe to delete.
