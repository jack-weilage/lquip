# verify/fuzz: do the numeric decoders decode what the encoder meant?

Independent check of `lab-tclow-sep-d6`, `lab-tclow-dct-d8`, `-d10`, `-d16`, `lab-critic-prog-p16-l15-f19`,
`lab-enc20-cast`, `-fn`, `-attr`. Chromium 158.0.8127.36 (headless shell through Playwright), Bun. Nothing outside this
directory was written; no cache was deleted or written (encoders were called directly).

## Verdict

- **Field extraction is exact for every payload an encoder can emit.** 0 wrong fields in 10.3 million probed payloads,
  exhaustive for sep-d6 and for the three 20-bit stylesheets. The failure cases exist, but only at or above 2^53, which no
  encoder can reach (largest caps: 8766887244595200 for dct-d16 and 8678218953600000 for prog, both below
  2^53 = 9007199254740992).
- **Malformed payloads never paint noise, but they do not degrade to "nothing or flat" either.** Non-numbers paint nothing;
  anything CSS can read as a number (negative, `1e15`, `12.7`, 40 digits, `NaN`, `calc(...)`) paints a smooth, plausible,
  unrelated placeholder.
- **Model = browser** on all 98 real payloads per method: harness dE differs from the model's dE by at most 0.036 per image
  (384 px model render) and the means agree to 0.006.
- **Encoders are deterministic and reproduce every stored payload** (98/98 per method, twice). Encode times are as claimed
  within noise, except sep-d6 (10.6-11.6 ms measured against 8.7 claimed).
- **enc20 stage 1 equals my brute force** on 6/6 images. The default encoder is not dE-optimal (see below).

## 1. Field extraction precision

`fields.mjs` (output `out-fields.txt`, `out-fields.json`). The exact field expressions are taken from each stylesheet
(asserted to occur in it) and evaluated in Chromium through the decoders' own route: an `@function` whose first parameter
is untyped (token substitution of `attr(l type(*))` / `var(--lqip)`) with typed `<number>` defaults, read back with
`getComputedStyle`. Expected indices are computed with BigInt from the decimal string.

Payload classes: for every field `N = k*S - 1, k*S, k*S + 1` (all k where there are at most 36000, otherwise the first
12000, the last 12000 and 12000 random), all-max, cap - 2 .. cap + 1, 0, 1, 2^j and 10^d with their neighbours up to 2^54
and 10^17, 2^53 - 2 .. 2^53 + 3, 5000 corner payloads (every field 0 or max), 300000 uniform random.

| method | payloads | in encoder range | wrong in range | JS model unpack wrong |
|---|---|---|---|---|
| tclow-sep-d6 | 967827 (exhaustive) | 967680 | 0 | 0 |
| tclow-dct-d8 | 921519 | 921399 | 0 | 0 |
| tclow-dct-d10 | 1215715 | 1215622 | 0 | 0 |
| tclow-dct-d16 | 2115748 | 2115730 | 0 | 0 |
| critic-prog-p16-l15-f19 | 1919216 | 1919198 | 0 | 0 |
| enc20-cast / -fn / -attr | 1048723 each (exhaustive) | 1048576 | 0 | 0 |

Why it holds: Chromium evaluates `N/S` as a true IEEE double division (not a multiply by the reciprocal), parses the
decimal token correctly rounded, and `floor(fl(N/S))` is exact for integers below 2^53.

Payloads that do decode differently from the decimal string, all out of the encoders' reach:

- not representable: `9007199254740993` (2^53 + 1) reads gain 0 instead of 1 in all tclow decoders; `9007199254740995`
  gain 0 instead of 3 and the next field flipped; `9999999999999999`, `10000000000000001`, `18014398509481983`.
- `N/S` rounding up across an integer: `100000000000000000` (exactly representable) in sep-d6 reads L2,0 = 0, exact
  value 2, because fl(1e17/72) = 1388888888888889. JS gives the same.
- prog adds the centre before the mod: `mod(var(--n) + 5,10)` is wrong from 2^53 - 5 on: `9007199254740990` reads
  L0,0c = 6, exact 5. Same for the `+ 524288` of the 20-bit decoders at `9007199254740991`.
- cap and above (`8766887244595200` for d16): the top field has no `mod`, the index runs past the table and the cubic is
  extrapolated. Not a decode error; paints a picture.

`edgerender.mjs` (`out-edgerender.txt`) repeats the test on the **real stylesheets**: 225-714 edge payloads per method
rendered at 96x64 and compared with the JS model, with a per-field projection (alpha = 0: decoded as intended, 1: off by
one step). Max |alpha| over 7156 field tests: 0.007 (sep-d6), 0.12 (d8), 0.13 (d10), 0.15 (d16), 0.08 (prog), 0.07
(enc20). No field is off.

Two facts found on the way:

- Typed `<number>` values inside `@function` are re-serialised with **6 significant digits** whenever they are used
  through `var()` (`explore2.mjs`: `calc(1/3)` comes back as 0.333333, 9007199254740990 as 9.0072e+15). Harmless here
  because only small indices and colour coefficients pass through typed parameters; any decoder that stores a large
  integer in a typed parameter and extracts fields from it later would break above 999999.
- The blob decoders drift further from the model in small boxes: at 96x64 the worst edge payloads reach mean 1.5, max
  11.7 of 255 and 11% of pixels off by more than 4 (dct-d16 `3771062225858559`); the same payload at 192x128 is max 6.7,
  at 384x256 max 5.2 (`worstsize.mjs`). The claimed "max 7.3-7.5" was measured at 192x128 only.

## 2. Malformed payloads

`malformed.mjs` (`out-malformed.txt`, sheets `malformed-<id>.png`, magenta = nothing painted). Same outcome for all
eight stylesheets unless noted.

| payload | paints |
|---|---|
| attribute absent, empty, one space | nothing |
| `abc`, `red`, `0x1F`, `#123456`, fullwidth digits, `1_000`, `123px`, `50%`, `12 34`, `12,34`, `1)`, `var(--nope)`, trailing dot `123.` | nothing |
| leading zeros, leading `+`, spaces, tab/newline around | the same picture as the plain number |
| `-1`, `-N` | tclow/prog: a picture (fields wrap, top index -1 extrapolated). enc20: valid, range is signed |
| `1e5`, `1e15`, `1.5e3` | a picture (decoded as that integer) |
| `123456.7`, `.5` | a picture (fractional index in the lowest field, cubic evaluated between levels) |
| cap, cap + 1, 2^53, 17 and 20 digits | a picture |
| 40 digits, 400 digits, `1e400` | a picture; the token is clamped to 3.40282e+38 (float max), not infinity |
| `NaN`, `infinity` | tclow/prog: a picture. enc20: flat black |
| `calc(100 + 23)` | the picture of 123 |
| prog below its usual length (`5`, `12`, `123`, `1234`) | a soft neutral picture, as designed (model diff mean 0.6-0.8) |

So: text degrades to nothing; numeric-looking junk degrades to a smooth unrelated placeholder, never to noise and never
to a flat colour. Nothing in the stylesheets can tell a valid payload from an out-of-range one.

## 3. Model versus browser on the real payloads

`modelvs.mjs` (`out-modelvs.txt`, `out-modelvs.json`). Payloads from `bench/out/<id>/results*.json`, rendered with the
harness's own `renderInBrowser` at 384 px; model rendered at the same size and scored with the harness's `score`.
Fresh renders are pixel-identical to the stored ones for all 8 methods x 98 images (max difference 0).

| method | set | px diff mean | px max | dE harness | dE model @384 | dE model @32 | max per-image gap @384 | @32 |
|---|---|---|---|---|---|---|---|---|
| tclow-sep-d6 | corpus | 0.470 | 2.0 | 9.919 | 9.920 | 9.918 | 0.032 | 0.038 |
| tclow-sep-d6 | holdout | 0.459 | 2.0 | 12.832 | 12.833 | 12.831 | 0.026 | 0.075 |
| tclow-dct-d8 | corpus | 0.741 | 4.7 | 9.342 | 9.341 | 9.339 | 0.017 | 0.045 |
| tclow-dct-d8 | holdout | 0.736 | 4.2 | 12.037 | 12.039 | 12.038 | 0.022 | 0.032 |
| tclow-dct-d10 | corpus | 0.740 | 4.6 | 8.864 | 8.865 | 8.863 | 0.016 | 0.030 |
| tclow-dct-d10 | holdout | 0.738 | 4.6 | 11.483 | 11.483 | 11.482 | 0.021 | 0.035 |
| tclow-dct-d16 | corpus | 0.763 | 5.2 | 8.051 | 8.052 | 8.050 | 0.025 | 0.028 |
| tclow-dct-d16 | holdout | 0.764 | 5.4 | 10.389 | 10.388 | 10.386 | 0.035 | 0.050 |
| critic-prog-p16-l15-f19 | corpus | 0.760 | 4.8 | 8.482 | 8.483 | 8.481 | 0.027 | 0.038 |
| critic-prog-p16-l15-f19 | holdout | 0.759 | 6.8 | 10.629 | 10.629 | 10.630 | 0.036 | 0.062 |
| enc20 (cast = fn = attr) | corpus | 1.121 | 5.9 | 10.893 | 10.892 | 10.887 | 0.015 | 0.046 |
| enc20 (cast = fn = attr) | holdout | 1.157 | 6.2 | 13.722 | 13.721 | 13.719 | 0.015 | 0.030 |

The three enc20 stylesheets give pixel-identical harness renders (`same3.mjs`: 0 of 196 comparisons differ). The enc20
model mean (1.12-1.16) is a little above the claimed 0.9.

## 4. Reproducibility and speed without caches

`repro.mjs` (`out-repro-run1.txt`, `out-repro-run2.txt`). `codec.encodeLab`, `P.encodeAll` + `P.choose(…, 0.15, ∞, 19)`
and `createEncoder().encode` called directly for all 48 + 50 images; timing on 12 + 12 images, 3 repeats each, median.
Machine shared (load 2.5-3 on 4 CPUs); the shipped `generateLQIP` timed in the same run as a reference.

| encoder | stored payloads reproduced | repeat differences | ms/image run 1 | run 2 | claimed | shipped reference in the same run |
|---|---|---|---|---|---|---|
| tclow-sep-d6 | 98/98 | 0 | 10.6 (min 6.9) | 11.6 | 8.7 | 14.2 / 13.1 |
| tclow-dct-d8 | 98/98 | 0 | 15.9 | 17.0 | 15.5 | 12.4 / 12.5 |
| tclow-dct-d10 | 98/98 | 0 | 19.2 | 19.7 | 20.1 | 18.4 / 15.9 |
| tclow-dct-d16 | 98/98 | 0 | 43.8 | 42.6 | 46.6 | 11.6 / 14.5 |
| critic-prog-p16-l15-f19 | 98/98 | 0 | 319 | 340 | 355 | 17.6 / 15.9 |
| enc20 (cast, fn, attr) | 98/98 each | 0 | 4.26 | 4.57 | 4.3 | 13.4 / 21.3 |

These are encoder-only times, as claimed. Image preparation is extra: 12.5-13 ms for tclow/prog (`prepareImage`),
4.9-5.6 ms for the 64 px copy of enc20. The reference includes file decoding, so it is not like for like.

Caveat on "without caches": the tclow and prog stylesheets are generated at import from
`bench/lab/tclow/cache/train-dct-flip.f64`, or from 958 images in `bench/lab/codec/train`; both are git-ignored.
`traincache.mjs` recomputed the matrix from the images: bit-identical (max difference 0). A checkout without either
cannot build these methods (inferred from .gitignore, not tested on a fresh clone). `bench/out/*/results.json` store
`encodeMsPerImage` of a cached run (0.11 ms for dct-d16), so that field is not an encode time.

## 5. The 20-bit encoder

`enc20check.mjs` (`out-enc20.txt`, `out-enc20.json`, `enc20-edge-sheet.png`, test images in `edge/`).

A. Stage 1 against my own brute force over all 2^20 payloads (forward model written from the stylesheet: masks,
hard-light compositing, Oklab base; own resampler, which matches the encoder's to 6e-16):

| image | brute force | stage 1 | default encoder | grid dE default | best of 2^20 by grid dE |
|---|---|---|---|---|---|
| kodim05 | 153187 | 153187 | 173604 | 8.572 (rank 24) | 7.823 (-179037) |
| kodim19 | 453156 | 453156 | 453149 | 9.624 (rank 4) | 9.500 (173667) |
| p-wide-3 | 156835 | 156835 | 156835 | 8.399 (rank 1) | 8.399 |
| coco-000724 | -416349 | -416349 | -416349 | 12.990 (rank 31) | 12.067 (-420445) |
| coco-001993 | 481827 | 481827 | 481827 | 10.651 (rank 2) | 10.500 (477731) |
| coco-003845 | -22938 | -22938 | -22938 | 10.653 (rank 3) | 10.632 (170598) |

Stage 1 is the exact optimum of its own objective on 6/6. Extra (`headroom.mjs`): rendering the grid-dE-optimal payloads
in the real harness gives mean dE 11.12 against 11.44 for the default encoder on these 6 images (better on 4, equal on
1, worse on 1). Six images only; the default objective trades dE for hue on purpose.

B. Edge images through the method's own pipeline: 22/22 return an integer in [-524288, 524287], identical across the
three carriers, and the three stylesheets render them alike.

| image | payload | source mean RGB | render mean RGB (min..max of R) |
|---|---|---|---|
| flat black | -524253 | 0,0,0 | 7,7,7 (4..15) |
| flat white | 524259 | 255,255,255 | 234,234,234 (211..243) |
| flat grey 128 | 104867 | 128,128,128 | 128,128,128 (106..151) |
| flat red | 109239 | 255,0,0 | 241,56,56 |
| flat green | 174789 | 0,255,0 | 70,252,70 |
| flat blue | -104872 | 0,0,255 | 35,65,188 |
| flat cyan / magenta / yellow | 174786 / 174777 / 174807 | | 70,250,255 / 225,70,232 / 203,221,70 |
| 1x1 orange | 174838 | 255,128,0 | 255,143,70 |
| 3000x10 / 10x3000 | -124508 / -109148 | 123,111,78 | 115,102,66 / 133,117,73 |
| alpha: left half transparent | 440863 | (188,172,163 over white) | 136,115,107 |
| alpha: fully transparent | -104861 | | 87,87,87 (59..105) |
| alpha gradient | 178277 | | 141,114,80 |
| 16-bit RGB PNG | -108380 | 122,110,76 | 122,107,66 (same payload as the 8-bit JPEG) |
| 16-bit grey PNG / grey JPEG | 174435 / 174435 | 113,113,113 | 112,112,112 |
| CMYK JPEG | 174180 | 116,103,67 | 118,104,60 |
| EXIF orientation 6 | 170596 | 121,110,76 | 124,109,59 (portrait box) |
| Display-P3 tagged PNG | -108380 | 121,109,76 | 122,107,66 |

All sensible. Limits of the format rather than of the encoder: a flat image is never flat (grey 128 renders 106..151,
no cell value is neutral), white tops out at 243, saturated blue and yellow are out of the base table's reach. A fully
transparent image gets a dark grey placeholder, and the alpha images get a placeholder that the critic track showed
stays visible behind transparent pixels; the encoder does not skip them.

## Files

`lib.mjs` (browser probe), `methods.mjs` (stylesheets, field layouts, models), `fields.mjs`, `edgerender.mjs`,
`worstsize.mjs`, `malformed.mjs`, `modelvs.mjs`, `repro.mjs`, `enc20check.mjs`, `headroom.mjs`, `same3.mjs`,
`traincache.mjs`, `cmyk.mjs`, `explore*.mjs` (number parsing, division, serialisation probes), `dump.mjs` + `css/`
(the stylesheets as tested). Run any of them with `bun bench/lab/verify/fuzz/<file>`.
