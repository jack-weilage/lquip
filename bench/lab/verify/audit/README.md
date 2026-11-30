# audit: bare-img decoders on a real page

Independent check of 16 methods in Chromium 158 (Playwright). All numbers below were measured here;
anything marked "inferred" was read from the CSS and not rendered.

## What was run

| script | purpose | output |
| --- | --- | --- |
| `dump.mjs` | import each method, write decoder CSS to `css/`, 6 payloads to `payloads.json` | console |
| `check2.mjs <dpr>` | 18 real-image scenarios, page with vs without attrs + decoder, pixel diff | `out/check2-dpr{1,1.5,2}.json`, `out/c2-dpr*/` |
| `c2where.mjs <short id>` | where the changed pixels are (interior, edge, outside the box) | console |
| `check345.mjs` | backgrounds, sizes/DPR/aspect/zoom, flow layouts | `out/check345.json`, `out/check345.log` |
| `sum345.mjs` | tables from `check345.json` | console |
| `check6.mjs` | print, forced-colors, dark scheme, PDF, attr() injection probe | `out/check6.json` |
| `montage.mjs`, `view4.mjs` | crops that were looked at | `out/m-*.png`, `out/v4-*.png` |

`out/` is git-ignored (394 MB of screenshots). Images: kodim23 for most tests, plus kodim19, p-wide-1,
p-square-1 for backgrounds and the portrait size runs.

Noise floor: gradients are dithered depending on page position, so the same payload at the same size
in two places differs by mean 0.1-0.5, max 1-7 of 255 at native size. Size comparisons are therefore
made after resampling both renders to 64 px on the long side.

## 1. Rules and byte accounting

No stylesheet has a per-image `url()`. Three have one constant `url()`: the SVG filter data URL in
`lab-tchigh-s103-n10x7`, `lab-tchigh-f265-n12x8`, `lab-tchigh-pcm170-n10x7-q4`. The other 13 have none.
Every image-specific bit is in the element's own attributes for all 16.

| method | carrier | selector | counted B/img (corpus mean) | reads besides payload | not counted |
| --- | --- | --- | --- | --- | --- |
| baseline, enc20-cast, enc20-fn | `style="--lqip:N"` | `[style*="--lqip:"]` | 21.1 / 21.4 | nothing | nothing |
| enc20-attr | `l="N"` | `[l]` | 10.4 | nothing | `l` is not a valid HTML attribute (`data-l` is +5 B) |
| tclow-sep-d6, dct-d8, dct-d10, dct-d16 | `l="N"` | `[l]` | 10 / 12 / 14 / 20 | nothing | same |
| critic-prog | `l="N"` | `[l]` | 14.2 (max 20) | nothing | same |
| critic-prog-cover | `l="N"` | `[l]` | 14.2 | `width` and `height` attributes, site property `--box` | width/height attributes, a `--box` declaration per cropped layout, 4 global `@property` names |
| tchigh-s103, s149-blobs | `l="A,B[,C]"` | `[l]` | 35.9 / 51.0 | nothing | `l` invalid attribute |
| tchigh-f265, pcm170 | `l="--q(...)"` | `[l]` | 92.7 / 63.6 | nothing | attribute is pasted into `background` as CSS |
| lumagrid-4x3-attr | `a="N"` | `[a]` | 18.5 | nothing | `a` invalid attribute |
| lumagrid-8x6-180b | `style="--a:..;--b:..;--c:..;--d:.."` | `[style*="--a:"]` | 82.0 | nothing | nothing |

Selectors (read from the CSS, not rendered): `[l]`, `[a]` and `[style*="--a:"]` are not restricted to
`img`; any element carrying that attribute, or any inline style that sets a site variable `--a`, gets
the decoder background (and the filter for the three filter decoders). `@function` names `--b --c --d
--g --q --r` and, for the cover decoder, `@property --Kx --Ky --fx --fy` are document-global.
The byte counts exclude the separating space (1 B, all methods).

attr() injection probe (`check6.mjs`): `url(...)` and `image-set(...)` in the attribute made 0
requests in all five attr decoders tested. For f265 and pcm170 the attribute is the whole
`background` value, so `l="red"` or `l="linear-gradient(red,blue)"` is honoured.

## 2. Loaded image untouched

Opaque JPEG, diff of page with decoder vs page without, differing pixels (max diff), DPR 1 / 1.5 / 2.

13 non-filter methods: 0 differing pixels in all 10 opaque scenarios at all three DPRs (block,
default inline, fractional box, object-fit cover, border-radius, box-shadow + outline, site filter
with higher and lower specificity, scale(1.37), rotate(7deg)).

3 filter decoders (s103, f265, pcm170), s103 shown (f265 and pcm170 within a few px):

| scenario | DPR 1 | DPR 1.5 | DPR 2 |
| --- | --- | --- | --- |
| block, integer box | 0 | 2532 (7) | 0 |
| default inline | 0 | 2210 (8) | 3426 (8) |
| fractional box 300.5x200.3 at 10.3,7.7 | 68 (5) | 300 (124) | 400 (248) |
| object-fit cover 300x300 | 79 (1) | 0 | 715 (8) |
| border-radius 40px | 304 (123) | 435 (131) | 801 (133) |
| box-shadow + outline | 24603 (107) | 54650 (108) | 98328 (107) |
| site `figure img{filter:grayscale(1)}` | 59803 (203) | 134556 (204) | 239222 (203) |
| scale(1.37) | 355 (33) | 411 (54) | 753 (70) |
| rotate(7deg) | 37190 (89) | 77839 (94) | 130114 (54) |

`c2where.mjs`: rotated image has 59-69% of interior pixels changed (mean 0.9-2.1); rounded corners
lose their antialiasing; the soft part of a box-shadow is replaced by a blurred halo; a site filter
with lower specificity than `[l]` is dropped. (Inferred, not rendered: a site filter with higher
specificity removes the decoder's blur, leaving hard cells while the image is pending.) The claim "alpha-keyed filter leaves an opaque image
bit-identical" holds only for an untransformed integer-aligned box at DPR 1 and 2.

Not opaque / not loaded (all 16, baseline included): the placeholder stays visible behind a
transparent PNG (76008 of 98304 px change, soft-edged disc), in object-fit:contain bands (30000 px),
in padding (10267 px), and behind a broken image with alt text. The filter decoders additionally
replace semi-transparent image pixels with blur: detail in a 50%-alpha half (mean |laplacian|) is 5.2
without decoder, 6.4-7.8 with background decoders, 1.6-1.9 with the filter decoders. Alt text of a
broken image is unreadable with the filter decoders. Chromium shows no alt text while pending.

PDF (`page.pdf`): with a filter decoder the loaded JPEG is rasterised, 578,512 B and no DCTDecode
stream, against 30,625 B with the JPEG embedded for every other method.

## 3. Background dependence

All 16 methods: 0 mean / 0 max on black, #808080, a parent with a conic-gradient background image and
`color-scheme:dark` with a dark Canvas. No alpha leaks.

## 4. Size and density

Difference from the 384 px render, compared at 64 px long side (mean / max of 255), see `sum345.mjs`.

- 13 non-filter methods: widths 96-1400 mean 0.12-0.57, max 4; DPR 2, 3, 1.25, 1.5 mean <= 0.69, max 2;
  DPR 1.1 / 0.9 and CSS zoom 1.1 / 0.9 mean 0.41-1.9, max 10 (baseline itself 0.41-1.69, max 4);
  aspect 1:3 to 3:1 against the stretched reference mean <= 1.47, max 7.
- 3 filter decoders: equal at 384; at 96 px mean 1.96-2.84, max 9-16; at 200 px 0.6-1.13, max 7;
  aspect 1:3 mean 1.3-1.93, max 12. The geometry uses px constants (`+1.5px`, `-.75px`).
- Seam detector (second difference of quarter-row and quarter-column means at native size): no value
  above 6.1 of 255 anywhere, and no method exceeds its own 384 px value by more than 5.3. The largest
  are at 96 px (s149-blobs 6.1, dct-d16 4.6, lumagrid-8x6 4.5).
- Looked at: 96 px renders x4, 1:3 and 3:1 boxes, 1400 px renders. No seams, tile gaps or edge
  darkening seen. lumagrid-8x6-180b shows ring-shaped arcs at every size (its own look, not a size
  artefact).

## 5. Harness independence

Pending image (hanging request), width/height attributes 768x512, box 384x256, against the harness
render: inline with max-width:100%;height:auto, block, flex item, grid item, 50% width, no
width/height attributes, picture/source. All 16 methods: mean <= 0.46, max <= 4 (dither noise).
An `img` with no `src` attribute gets Chromium's own 1 px inset outline (max 145-192, all methods).

The harness's transparent 1x1 GIF only works with explicit width and height: with `height:auto` the
loaded GIF's 1:1 ratio wins and the box becomes 384x384.

Cover decoder: `--box:1` in a 256x256 object-fit:cover box equals the centre crop of the 384x256
render (mean 0.33, max 3); without `--box` it equals the plain decoder, which is the stretched
render (12.0 / 40 from the centre crop).

## 6. Print, forced colors, dark

- `print` media emulation and dark colour scheme: 0 / 0 for placeholder and loaded image, all methods.
- `forced-colors: active`: every placeholder disappears (identical to no decoder, 0 / 0), all 16.
  With the filter decoders the loaded image differs by mean 0.027, max 9.

## Not tested

Firefox and Safari; cost of keeping a filter on every image; `--lqip: N` written with a space;
selector collisions were read from the CSS, not rendered.
