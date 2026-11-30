# font2audit: independent audit of the font-as-decoder track (lab-font2-*)

Chromium 158 (Playwright headless shell), 4 shared CPUs. Everything here was measured with my own pages; the track's
`p0x` scripts were only read. Errors are mean / max absolute channel difference on the 0..255 scale unless a line says dE.
Outputs are in `out/` (git-ignored). Nothing outside this directory was edited, except that
`bun bench/run.mjs lab-font2-<tier> --corpus holdout` rewrote `bench/out/lab-font2-*/results.holdout.json` with identical numbers.

## Verdict in one paragraph

The quality ladder and the decoder size are exactly as claimed, and the decoder is robust to everything a page can
*inherit*. The method is nevertheless fragile at the edges of a real site: the placeholder is absent from the first
frame in most loads (and for the whole of any long main-thread task that follows first paint), the wrapper rule makes
the real image collapse to 0x0 in every shrink-to-fit context and stretches it elsewhere, a blocked font paints solid
black blocks, and a strict CSP needs two `data:` allowances, not one. The blocked-font failure can be made invisible
with CSS plus a 32-byte change to the constant font (M4 below), which the track listed as "not found".

## 7. Ladder on holdout (ladder-fresh.mjs, out/ladder-official.txt, out/ladder-fresh.txt)

| tier | claimed dE / ssim @ B | official rerun | re-encoded without the cache |
|---|---|---|---|
| n6 | 11.60 / 0.280 @ 10.6 | 11.60 / 0.280 @ 10.6 | same, payloads 50/50 identical |
| n12 | 10.22 / 0.396 @ 15.2 | 10.22 / 0.396 @ 15.2 | same, 50/50 |
| n14 | 9.40 / 0.479 @ 20.5 | 9.40 / 0.479 @ 20.5 | same, 50/50 |
| n24 | 8.47 / 0.565 @ 29.1 | 8.47 / 0.565 @ 29.1 | same, 50/50 |
| n48 | 6.80 / 0.721 @ 57.6 | 6.80 / 0.721 @ 57.6 | same, 50/50 |
| n96 | 5.49 / 0.824 @ 106.9 | 5.49 / 0.824 @ 106.9 | same, 50/50 |

Confirmed. The encoder is deterministic and the cache is honest. Corpus n24 6.65 and n96 4.49 were also reproduced (c5b-m4.mjs).

## 1. First paint (c1-firstpaint.mjs; 50 placeholders, local HTTP server, CDP screencast)

"missing" = time between the first frame that shows the page header and the first frame with all 50 placeholders final.

| CPU | font2-n24: complete in first frame | font2-n24: missing | tclow-dct-d10: complete in first frame |
|---|---|---|---|
| 1x | 5 of 12 loads | 0-34 ms | 12 of 12 |
| 4x | 1 of 12 | 0-83 ms | 12 of 12 |
| 20x | 0 of 12 | 133-567 ms | 12 of 12 |
| 1x, 4 s long task right after first paint | 4 of 10 | 0 or 4016-4034 ms (6 of 10 loads) | 10 of 10 |

- Inline or external stylesheet and cold or warm HTTP cache make no systematic difference (each cell above pools 3 loads of each of the 4 combinations).
- Raw or fallback text was never visible: 0 frames with a non-blank, non-final placeholder in 82 font2 loads, including the long-task case (past the 3 s block period) and with `--force-effective-connection-type=Slow-2G / 2G / Offline` (I did not verify that the flag changed `navigator.connection.effectiveType`).
- New: the font finishes loading in a main-thread task. If the page blocks the main thread after first paint (hydration), the placeholder stays missing for the whole task: 4.0 s for a 4 s task in 6 of 10 loads. The gradient method painted in the first frame every time.

## 2. Text leakage (c2-leak.mjs, c2b-clip.mjs)

| channel | shipped (`content:attr()/""`) |
|---|---|
| innerText, textContent, TreeWalker text nodes | no payload |
| Ctrl+A selection string, double-click, drag selection | no payload; select-all changes no pixel inside the placeholders |
| real clipboard after Ctrl+A, Ctrl+C: text/plain | no payload |
| real clipboard: text/html | wrapper elements with their payload attributes are copied (6 of 6); nothing renders without the stylesheet |
| window.find | no match (control string matches) |
| accessibility tree (CDP getFullAXTree) | 0 payload hits, 15 nodes; without the `/""` alt: 6 of 6 payloads exposed, 91 nodes |
| print to PDF, pdftotext | no payload text; the placeholders print |
| DOMSnapshot.captureSnapshot layout text | all 6 payloads present as layout text (tools that read the layout tree see it) |

- New: printing is expensive. A page with 6 placeholders makes a 1,882,580-byte PDF (filter rasterised); the same page with tclow-dct-d10 is 8,259 bytes, with flat colours 7,418.
- Not tested: Chrome's find-in-page UI, Translate, reader mode, real screen readers, other engines (older Firefox/Safari drop the `/""` alt syntax according to the track; then the declaration, and the placeholder, is dropped).

## 3. Layout robustness (c3-layout.mjs; 9 payloads incl. n6/n24/n96, aspects 1:3 to 3:1)

Error is against a control `<img>` of the reference render in the same context; the control's own floor is mean 1.1-1.35.

| group | result (mean over items / worst item mean) |
|---|---|
| width 80-1600 px at DPR 1 | 0.93-2.03 / 1.7-3.64 (worst at 80 px) |
| DPR 1.5, 2, 3 | 0.76-1.02 / 1.53-1.81; 97 px at DPR 1.5: 1.99 / 3.2 |
| `html{zoom}` 0.5-3, `--force-device-scale-factor` 0.75 / 1.1 / 1.25 | 1.05-1.61 / 1.74-2.71 |
| fractional offsets | 1.11-1.28 / 1.81-2.15 |
| flex, grid, inline-block, table, float, abs-pos with a definite size; rtl; vertical writing modes with a definite size | 1.03-1.33 / 1.67-2.12 (floor) |
| 46 hostile inherited text style sets, one at a time and all at once | 1.35 / 2.31 = floor, every one |
| ancestor opacity, filter, blend, mask, clip-path, zoom 1.7 | 0.51-2.03 / 0.8-3.5; ancestor zoom .33: 2.51 / 3.9 |
| forced-colors, dark scheme, print media, forced dark (blink setting, verified active), text autosizing x2, default font size 40 | floor |
| minimum font size 24 (Chrome UI maximum) | floor |
| minimum font size 36 (only reachable by policy/flag) | 27.3 / 52.4 (broken) |
| padding 10px + border on the wrapper | 29.4 / 39.4: placeholder starts at the padding edge and is sized to the content width |

Author (or user) `!important` rules that reach pseudo-elements break it; rules on `*` alone do not:

| rule | mean / worst |
|---|---|
| `*{font-family:Arial!important}` | floor |
| `*,*::before,*::after{font-family:Arial!important}` | 132 / 148 (black blocks) |
| `*,::before,::after{font-size:16px!important}` | 122 / 136 |
| `*,::before,::after{letter-spacing:.12em!important;word-spacing:.16em!important;line-height:1.5!important}` | 30.7 / 55.6 |
| `*,::before,::after{filter:none!important}` | 24.4 / 31.2 |
| `*,::before,::after{transform:none!important;scale:none!important}` | 58.9 / 146 |
| `::before,::after{content:none!important}` | 155 / 178 (no placeholder) |
| `*,::before,::after{color:#000!important;background:#fff!important}` | 5.6 / 10.2 |

A true user-origin stylesheet could not be injected in headless Chromium; the author `!important` rows are the stand-in (inferred to behave the same). Worst cases: `out/c3/worst-*.png`.

## 4. With a real image (c4-image.mjs, c4b-lazy.mjs, out/c4/montage.png)

- Loaded opaque image, picture / div / a wrappers, DPR 1 and 2: pixel-identical (0 / 0) to the same page without the decoder rules.
- It is not identical to the same markup with no CSS: the required `img{display:block;width:100%;height:auto}` changes layout.
- Stalled image: box 400x266.41, placeholder identical to an empty wrapper of the right aspect. `loading=lazy` with `<source>`, 20000 px below the fold: 0 requests before scroll, 0 / 0 after load.
- Transparent PNG: placeholder shows through for good (mean 36.9, max 212 against no decoder).
- `object-fit:cover` in a 300x300 wrapper: placeholder is the uncropped picture squeezed into the top; 26% of the box is uncovered while loading; error against the loaded image at 16x16 is 67 (22 for a wrapper with the image's aspect).
- Image 404: placeholder stays forever under the alt text.
- Layout against the same markup without the decoder (img 512x341 with width/height attributes):

| context | bare img | decoder `<picture>` |
|---|---|---|
| block flow, 800 px column | 512x341 | 800x533 (stretched) |
| inside a paragraph of text | 512x341 inline | 800x533, breaks the line |
| figure, text-align:center | 512x341 centred | 800x533 |
| 300 px column with `max-width:100%` | 300x200, next block at y 233 | 300x200, next block at y 226 (baseline gap gone) |
| grid 1fr 1fr | 512x341 | 400x266 |
| inline-block parent, inline-block wrapper, float, flex row item, flex column align-items:center, grid auto column, auto table cell, abs-pos parent, width:fit-content parent, vertical-rl ancestor | 512x341 | **img 0x0: the real image disappears** (9 of 15 contexts) |

## 5. Blocked font (c5-blocked.mjs, c5b-m4.mjs, out/c5/montage.png)

- CSP `font-src 'self'`, `--disable-remote-fonts`, one flipped byte, truncated font: identical result, font status `error`, solid **black blocks** over the top part of every placeholder (28.6% of the test page inked, mean error 74.7). Not "blurred fallback text": the alpha-key filter makes the blurred text opaque.
- New: the SVG alpha-key is a second `data:` resource. With `font-src data:` allowed but `img-src`/`default-src` without `data:`, Chromium blocks the filter ("Loading the image 'data:image/svg+xml…'"), and the placeholders get faded, undersized edges (mean 3.6-8.3, max 166).
- Mitigations, shipped render as reference, blocked = CSP `font-src 'self'`:

| variant | normal render error | ink when blocked | min-font-size 24 | `*::before{font-family:Arial!important}` |
|---|---|---|---|---|
| shipped | 0 | 28.6% | 0 | 29.2% ink |
| M1 `color:transparent` / `-webkit-text-fill-color:transparent` | 91.7 (COLR layers vanish too: claim confirmed) | 0 | - | - |
| M2 `color:#999` | 0 | 28.3% (grey blocks with fringes) | 0 | 29.0% |
| M3b `@font-face{size-adjust:32000%}` + `font:.1px/32px q` | 0 (max 0) | 0% | 22.8 (broken) | 0% |
| **M4** glyph outlines drawn 27000 units (720 px) below their origin + `top:calc(100cqw*-15/var(--w))` | 0.11 (max 8) | **0%** | 0.11 | **0%** |

- M4 through the real harness: n24 corpus 6.650 (shipped 6.649), n96 corpus 4.491 (4.487), n24 holdout 8.472 (8.471). Font 1340 B (+32), stylesheet 3963 raw / 1934 brotli (+11). At widths 80-1200, DPR 1.5/2 and scrolled positions it differs from shipped by mean 0-0.04, max 13. Blocked: 0 non-white pixels at 80, 240 and 640 px, including 23-row n240 payloads. Only Chromium was tested; whether other engines cull text whose line box is outside the clip is unknown.

## 6. Accounting (c6-account.mjs, esc/)

- One stylesheet for all six tiers: confirmed byte-identical. 3895 raw / 2199 gzip / 1923 brotli; font 1308 B (1744 base64); rules alone 585 brotli.
- That stylesheet is scoped to `div`. For div + picture + a: 4705 / 2226 / 1927; plus the required img rule: 4873 / 2256 / 1952. `data-*` names (valid HTML): 4545 / 2219 / 1928 and +5 B per image.
- Per image the harness counts `e="…"` without the separating space: +1 B in real markup (n24 holdout 30.1, n96 107.9).
- Escaping, measured with real engines on the holdout payloads (only `'` is hit; `+` never occurs):

| engine | escapes | n24 | n96 |
|---|---|---|---|
| none (harness) | | 29.1 | 106.9 |
| Jinja2 3.1.6, Ruby ERB, Go html/template (run) | `'` -> 5 B (Go also `+`) | 30.6 | 113.4 |
| PHP 8.3 htmlspecialchars (run) | `'` -> 6 B | 31.0 | 115.1 |
| React/Vue SSR (documented table, not run) | `'` -> 6 B | 31.0 | 115.1 |
| Handlebars (documented, not run) | `'` `` ` `` `=` -> 6 B | 34.4 | 129.7 |
| mustache.js (documented, not run) | also `/` | 34.8 | 131.8 |

- Measured character shares over 20,765 payload characters: `'` 1.35%, `+` 0.00% (claim: 2.3%), `=` 1.65%, `` ` `` 0.83%, `{` 1.58%, `\` 0.60%. 25 of 588 payloads contain `{{`, 57 contain `\`: hazards when a payload is pasted into template source rather than passed as data.
- New: the shipped codebook has 85 distinct entries, not 90. Entries for `+ d e v }` are exact duplicates of a neighbour after palette quantisation and are never emitted, so 5.6% of the alphabet is dead.
- On the wire (page of 50, holdout): attribute on an existing div costs 23.9 gzip / 23.4 brotli at n24 and 82.0 / 79.8 at n96 (claim 22.2 / 20.9 and 81.4 / 79.0, measured differently). A new wrapper adds 11 B raw (div) or 19 B (picture) but only about 0.1-0.2 B compressed.

## What a site must guarantee before shipping this

1. Every wrapper gets its width from outside (block in a sized column, grid track, explicit width). Never a shrink-to-fit parent, never padding on the wrapper, and the image is meant to fill the wrapper.
2. The wrapper's aspect equals the image's; no `object-fit:cover` crops, no transparent images, and a plan for failed images.
3. CSP allows `data:` in both `font-src` and `img-src` (or the default), on every page that carries the stylesheet.
4. No `!important` rule anywhere (site, third-party widgets, user-style extensions) that targets `::before` with font-family, font-size, spacing, filter, transform/scale or content. Use M4 so that these and blocked fonts fail to nothing instead of black blocks.
5. Accept that the placeholder is usually one frame late, and as late as the first long task after first paint; if it must be in the first frame, use a gradient method.
6. Payloads pass through the template engine as data; budget +1.5 to +6.5 B (n24-n96) for `'` under common escapers, or retrain without `'`, `` ` `` and `=`.
7. Print styles should hide the placeholder (`@media print`) unless a megabyte-scale PDF is acceptable.
8. Chromium only so far. Nothing here says anything about Firefox or Safari.
