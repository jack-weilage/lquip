# CSS-only LQIP study: findings

lquip packs a blurry image placeholder into a 20-bit number and decodes it with CSS alone. This study built and measured more than 330 alternative decoders in Chromium 158 against 98 photographs, had the leaders ranked blind, and checked the claims independently. Nothing in `src/` was changed.

The illustrated version of this report, with charts and side-by-side sheets, is at https://claude.ai/artifact/QzdNYoE8XvSfzKp9ZMTddG (private to the repository owner unless shared).

## Summary

- **A free upgrade exists.** A new encoder for the shipped format, with the shipped CSS untouched, takes dE from 13.60 to 10.89 on the tuning set and from 16.23 to 13.72 on held-out photos. It searches all 2^20 payloads against a model of the decoder in about 4 ms per image (`bench/lab/enc20/encoder.mjs`).
- **One attribute can carry far more than 20 bits.** A decimal number read with `attr(l type(*))` is an exact 64-bit float, so one number holds 53 bits and several numbers fit in one attribute.
- **Colour matters more to the eye than detail.** Codecs tuned on mean colour error (dE) spend nearly every bit on luma. Blind judges rated them far below colour-correct placeholders at the same size. Moving bits to chroma raised blind scores by 1.1 to 3.1 points at the same bytes and with the same renderer.
- **CSS-only can match a tiny image.** Five numbers (93 bytes raw, 41 compressed) were judged level with a 16 px WebP data URI (197 raw, 79 compressed).
- **The best-looking decoders are expensive.** They cost 4 to 9 times the shipped decoder's style work per image, and they need `@function` (Chrome 139+, Safari 27.3 beta, not Firefox).

## What to use

Every row was rendered in Chromium 158. All but the font decoder work on a bare `<img>` and leave the loaded image pixel-identical. "Judged" is the blind score from 11 Opus judges on a common scale. dE is mean Oklab distance x100 at 32 px (lower is better). Compressed bytes are the marginal brotli cost per image in a realistic page. Style work is style recalculation per image relative to the shipped decoder, with a unique payload per image.

| Option                                      | Markup per image                                   | Raw / compressed bytes | Judged (0–10) | dE corpus / held-out | Stylesheet (brotli) | Style work vs shipped |
| ------------------------------------------- | -------------------------------------------------- | ---------------------- | ------------- | -------------------- | ------------------- | --------------------- |
| What ships today                            | `style="--lqip:174436"`                            | 21 / 5                 | 0.0           | 13.60 / 16.23        | 511 B               | 1.0×                  |
| Same format, new encoder                    | `style="--lqip:…"`                                 | 21 / 5                 | 0.6           | 10.89 / 13.72        | 511 B               | 1.0×                  |
| One number, 8 digits                        | `l="35847208"`                                     | 12 / 6                 | 2.3           | 9.34 / 12.04         | 767 B               | 0.8×                  |
| One number, 16 digits                       | `l="3646334173652918"`                             | 20 / 10                | 3.2           | 8.05 / 10.39         | 1,290 B             | 2.5×                  |
| 4×3 colour grid, three numbers              | `l="112658779575414,2290846577501542,…"`           | 53 / 26                | 5.6           | 8.62 / 11.41         | 363 B               | 1.1×                  |
| Two numbers, colour-first                   | `l="37539152426709,574806093357184"`               | 34 / 17                | 6.0           | 7.76 / 10.21         | 1,606 B             | 2.2×                  |
| Three numbers, colour-first                 | `l="41258641123267,410964358255809,…"`             | 51 / 25                | 7.3           | 6.64 / 8.63          | 2,513 B             | 4.1×                  |
| Five numbers, colour-first                  | `l="--q(3736513955598017,…)"`                      | 93 / 41                | 9.2           | 6.03 / 7.95          | 3,453 B             | 9.3×                  |
| Font decoder, about 10 characters (wrapper) | `c="EBaCg?^R1"`                                    | 14 / 11                | 6.3           | 8.19 / 10.22         | 1,923 B             | 0.2×                  |
| Font decoder, 24 characters (wrapper)       | `e="BZ:]BCsMPBCsg?G:gC?1:tW?:"`                    | 28 / 24                | 6.3           | 6.65 / 8.47          | 1,923 B             | 0.2×                  |
| Reference: 16 px WebP data URI              | `style="background:url(data:image/webp;base64,…)"` | 197 / 79               | 8.4           | 5.07 / 6.23          | –                   | 0.1×                  |

- **Changing nothing but the encoder** is worth doing, but the format itself is the limit: both versions were the lowest-rated placeholders in the study.
- **For galleries on a bare `<img>`**, the two-number colour-first codec (34 bytes) is the best trade found. The plain 4x3 colour grid is close, with a 363-byte stylesheet and little extra cost, at 53 bytes.
- **For a few hero images**, three to five numbers reach 7.3 to 9.2 but cost 4 to 9 times the shipped style work each.
- **With a wrapper element**, the font decoder gives the most quality per byte below 30 bytes, with the conditions listed below. Judges split on it: the 24-character tier scored 7 to 8 in two line-ups and 3.8 in a third.
- **One number alone** (12 to 20 bytes) beats the shipped format clearly, but stays grey-brown on colourful photos.

The full table of headline methods is `bench/lab/verify/judged/summary.md`; `bun bench/compare.mjs` lists every measured method.

## How the shipped decoder works

- One integer in `style="--lqip:N"`; nine bit-fields extracted with `mod(round(down, N / 2^k), 4)`.
- Eight bits pick an Oklab base colour (2 for lightness, 3 each for a and b). Twelve bits give six cells in a 3x2 layout one of four greys each.
- Each cell is a radial gradient with ten eased alpha stops, composited over the base with `background-blend-mode: hard-light`, so a grey lightens or darkens the base colour.
- Everything is a background, so it works on a bare `<img>` and disappears under the loaded image.
- Limits: one hue per image, and no neutral grey level, so even a flat grey image renders with a 106 to 151 range.

## Techniques that held up

Carrying the bits:

- `attr(l type(*))` instead of a custom property. The raw number token keeps all 53 bits; typed `<number>` paths round to six significant digits.
- Mixed-radix fields, so level counts need not be powers of two and a decimal number is filled almost exactly.
- Several numbers in one attribute: `l="A,B,C"` in ascending order splits with `min()`, `clamp()` and `max()`. Beyond three, the attribute holds a function call, `l="--q(A,B,...)"`.
- Variable length: ordering digits by importance makes a shorter number a valid coarser image.

Spending the bits:

- A transform codec in `calc()`: quantised cosine coefficients with a per-image gain, dequantised by a cubic in the index.
- Colour-first allocation: chroma coefficients up to 4x3 or 5x4 at an allocation weight of 16 to 24, where the luma-led codecs used 3.
- Guaranteed bits for the two mean-chroma fields, to avoid colour casts.

Painting:

- `@function` as a macro system. The shipped decoder rewritten with it is pixel-identical at 320 bytes brotli instead of 511.
- Least-squares control values, which let plain two-stop gradients reach bicubic quality.
- One background tile per blob: same pixels, less raster work.
- A colour font as the decoder: each character of an attribute maps to a 3x2 colour patch in a 1.3 kB COLR font, painted by a blurred pseudo-element.

Encoding:

- Analysis by synthesis against a model of the browser's output. The models match Chromium to about one grey level in 255 on average.
- Exhaustive search for the 20-bit format: hard-light with a grey source is affine in the backdrop, which makes all 2^20 payloads searchable in 1.5 ms.
- Cover-aware decoding: reading `width` and `height` with `attr()` lets the placeholder crop like `object-fit: cover`.

## What independent checks changed

Overturned:

- **dE as a guide to quality.** Luma-led codecs lead on dE and were judged far below colour-correct ones.
- **The filter-based renderer leaves the image untouched.** Only for an integer-aligned, untransformed box. With fractional positions, rounded corners, transforms or box shadows it alters the loaded image, and it overrides a site's own `filter`. The recommended ladder uses gradients only.
- **The shipped decoder is cheap.** With a different payload per image it costs about 530 µs of style work, not 115. Earlier measurements repeated payloads, which Blink caches.
- **Style cost is paid once.** Changing any inherited or custom property on an ancestor re-runs every decoder on the page. `content-visibility: auto` on a container defers the cost; `loading="lazy"` does not.

Conditions on the font decoder:

- It missed the first frame in 7 of 12 loads.
- It can collapse the image in shrink-to-fit layouts.
- It needs `data:` allowed for fonts and images.
- It painted black blocks when the font was blocked; the audit found a fix that costs 11 compressed bytes.

Held:

- Decode exactness: 10.3 million probed payloads, no wrong field. Decoding only fails at or above 2^53, which no encoder emits.
- Every headline score reproduced on both photo sets, including re-encodes with caches bypassed.
- A loaded opaque image is pixel-identical under every gradient decoder, and placeholders do not depend on page background, size or density.

Other limits:

- The five-number codec's attribute is a CSS function call, so attribute content can paint arbitrary gradients. Use it only with trusted markup.
- In forced-colours mode every placeholder disappears. All of them, shipped included, stay visible behind transparent images.
- `l` is not a valid HTML attribute; `data-l` adds 5 raw bytes and nothing measurable on the wire.
- Only Chromium 158 was run. Safari 27.3 and the Firefox fallback path were never tested.
- Raster was software-only, so paint numbers do not transfer to a phone GPU.

## How the judging worked

- Eleven blind Opus judges, each shown four contact sheets (24 photos) with lettered columns and no method names, across five line-ups of 11 to 15 methods.
- A score only means something inside its line-up: the same placeholder was marked lower beside better ones. `bench/lab/verify/judged/adjust.py` fits one offset per line-up by least squares; methods shared between line-ups tie the scale together.
- The five-number gradient codec and the WebP reference never shared a line-up. Its filter-rendered sibling did, and both judges ranked it above the WebP (7.75 against 7.25).
- Four earlier judges on a different model put the families in the same order.

## Not built yet

- A cheaper colour-first decoder. A plain per-node grid decoder cost a third of the style work with a 0.9 kB stylesheet, but was only tried luma-led.
- Colour-first at one number. Heavier chroma weighting and a chroma-from-luma term at 53 bits did not convince the judges.
- Tuning against judges instead of dE. Colour error and spurious texture together explain the scores much better than dE does.
- A smoother font decoder, since judges marked it down for its mosaic look. Built since: see `bench/lab/font3/README.md`. A smoothness-trained codebook on 2x2 patches was ranked above the decoder here at 24 characters; a larger blur was ranked below it; a filter-free COLRv1 font works but rasters 16 times slower; rastering the blur small and stretching it cuts the decoder's total CPU to a tenth at 4 characters, at the price of a compositor layer per image.

## Where things are

- `bench/README.md`: the harness, the method contract and the metrics.
- `bench/lab/RESEARCH.md`: first-round research notes.
- `bench/lab/enc20`: the drop-in encoder and smaller decoders for the shipped format.
- `bench/lab/tclow`, `bench/lab/tchigh`: generators for the one-number and multi-number codecs.
- `bench/lab/verify/chroma-high`: the colour-first configurations (`bench/methods/lab-colour-*.mjs`, `lab-chromahi-*.mjs`).
- `bench/lab/font2`: the font decoder. `bench/lab/font3`: its follow-up (efficiency against the shipped format, smoothness, a filter-free COLRv1 font).
- `bench/lab/verify`: the audits (`audit`, `fuzz`, `font2audit`, `perf`), and `judged` with the judges' scores and the report generator.

The codec stylesheets are generated from 958 training photos that are not in the repository; `bench/lab/codec` has the script that fetches them.

```bash
bun bench/run.mjs lab-colour-s96-n6x5-blobs --sheet
```

```bash
bun bench/compare.mjs
```

Photographs: the Kodak test suite and Lorem Picsum (48, used for tuning) and COCO val2017 (50, held out). Browser support from MDN browser-compat-data.
