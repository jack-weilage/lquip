# perf: what the CSS decoders cost the browser (independent check)

Chromium 158.0.8127.36 headless shell through Playwright, own measurement code (nothing reused from the labs' `perf.mjs`).
All numbers below were measured here; anything inferred is marked.

## What was run

| script | what it does | output |
| --- | --- | --- |
| `lib.mjs` | page builder, unique payloads, trace helpers (phase sums, content-frame detection) | |
| `bench1.mjs <cfg> <reps>` | page load of 200 / 1000 placeholders at 300x200 CSS px, viewport 3000x4000 (200 visible), DPR 1; `n200` 6 reps, `n200x4` (CPU throttling 4x) 5 reps, `n1000` 5 reps, `n200dup` (22 payloads repeated) 3 reps. Methods interleaved in a fresh random order per rep, fresh renderer per run | `out/bench1-*.jsonl`, `out/summary-*.tsv`, `out/analysis-n*.txt` |
| `interact.mjs` | 200 placeholders, 25 visible; body class toggles, hover, element class toggle, wheel scroll, viewport resize (3 reps) | `out/interact.jsonl`, `out/analysis-interactions.txt` |
| `ontop.mjs`, `ontop2.mjs` | real image loaded on top; attribute removed; forced repaint; reload (2-3 reps) | `out/ontop*.jsonl` |
| `offscreen.mjs` | 1000 placeholders, 30 visible: plain, `content-visibility:auto` (group / self), `loading=lazy` (2 reps) | `out/offscreen.jsonl` |
| `memory.mjs` | memory-infra dump + smaps of the renderer, 1000 placeholders, after two forced GCs (2 reps) | `out/memory-n1000.jsonl` |
| `notrace.mjs` | cross-check of recalc with `Performance.getMetrics` and no tracing | `out/notrace.log` |
| `opt/` | pixel-preserving rewrites of `lab-tclow-dct-d10` (`variants.mjs`), identity check and timing (`measure.mjs`, `ab.mjs`) | printed |
| `analyze1.mjs`, `analyze2.mjs` | summaries | |

Method notes that matter for reading the numbers:

- Phases are sums of Chrome trace events: `UpdateLayoutTree` (style recalc), `Layout`, `PrePaint`+`Paint`+`Layerize`, `RasterTask`. "CPU" = thread CPU time (`tdur`), "wall" = `dur`. `Performance.getMetrics` recalc agrees with the trace sum (same column in `analysis-*.txt`), and runs without tracing give the same recalc (`notrace.log`), so tracing does not inflate it.
- **Raster is software raster** (`ZeroCopyRasterBuffer` on worker threads, `SoftwareRenderer` in viz). There is no GPU here. Raster numbers say nothing reliable about a phone GPU; main-thread numbers (style, layout, paint record) do transfer.
- "frame" = wall time from `navigationStart` to the compositor `DrawFrame` after the last visible tile was rastered. The batch was pinned to 2 of the 4 CPUs (`taskset -c 0,1`) while the other scripts ran on the other 2, so frame times are 2-core numbers.
- CPU throttling 4x (`Emulation.setCPUThrottlingRate`) slows the renderer main thread only; raster workers are not throttled.
- The machine is noisy: thread CPU time of an identical page varied up to 1.8x between runs (likely SMT / host contention). Read median and `[min..max]`; the minimum is the best estimate of the uncontended cost.
- **Payloads are unique per element** (98 real corpus+holdout payloads, then real payloads with every number moved by ±k, font2 strings rotated; the WebP reference repeats its 98). This matters, see finding 1.
- Font2's wrapper element gets a second paint when its data: font arrives (two "significant paints" in most font2 runs); the frame time includes it.

## Findings

### 1. Repeated payloads hide most of the recalc cost of `style="--x:N"` decoders

Blink shares element data between elements with identical attributes and then hits its matched-properties cache.
With 22 payloads repeated over 200 elements the shipped decoder shows 60-91 µs/element; with 200 different payloads it costs 533 µs.

| style recalc µs/element (CPU, median [min..max]) | unique payloads | 22 payloads repeated |
| --- | --- | --- |
| baseline (shipped) | 533 [513..622] | 91 [85..98] / 60 [59..62] |
| lab-enc20-prop | 247 [228..413] | 41 [40..75] / 31 [28..42] |
| lab-priorart-lumagrid-8x6-180b | 4647 [4581..5006] | 853 [763..1277] / 524 [509..533] |
| lab-enc20-fn (style carrier, `@function`) | 248 [176..362] | 180 [174..225] / 314 [178..338] |
| lab-tclow-dct-d10 (`attr()` carrier) | 504 [466..780] | 542 [483..845] / 685 [492..713] |
| lab-tchigh-s149-n12x8 (`attr()` carrier) | 2694 [2372..3489] | 2561 [2451..3027] / 2440 |

Only plain `var()` decoders on a `style` carrier are affected; `attr()` carriers and `@function` decoders are not cached.
The tclow and tchigh labs cycled 48 payloads over 200 elements, which is why they report "baseline 115-125 µs" (533 x 48/200 = 128). The enc20 lab used 200 random payloads and got 508 µs, which is the right figure. On a real page every image has its own payload.

### 2. Page load, 200 placeholders at 300x200 (unique payloads)

Thread CPU time, median of 6; "over flat" = paired difference with the flat-colour run of the same rep.

| method | style µs/el [min..max] | layout µs/el | paint µs/el | main thread over flat µs/el | raster CPU over flat ms/el | frame ms | frame over flat ms/el [min..max] |
| --- | --- | --- | --- | --- | --- | --- | --- |
| flat colour | 5 [4..7] | 3 | 14 | 0 | 0 | 95 | 0 |
| ref-datauri-webp-16 | 44 [29..59] | 4 | 29 | 62 | 0.39 | 216 | 0.54 [0.37..0.96] |
| baseline | 533 [513..622] | 3 | 72 | 582 | 3.52 | 947 | 4.15 [3.99..5.00] |
| enc20-prop | 247 [228..413] | 3 | 75 | 305 | 3.73 | 924 | 4.14 [3.50..5.29] |
| enc20-fn | 248 [176..362] | 4 | 91 | 316 | 3.65 | 895 | 4.00 [3.72..5.26] |
| tclow-sep-d6 | 215 [167..310] | 3 | 40 | 233 | 0.91 | 340 | 1.11 [1.00..1.75] |
| tclow-dct-d8 | 429 [397..798] | 4 | 150 | 555 | 3.55 | 937 | 4.20 [3.77..6.24] |
| tclow-dct-d10 | 504 [466..780] | 4 | 143 | 624 | 3.30 | 920 | 4.18 [3.56..5.22] |
| tclow-dct-d16 | 1357 [920..1613] | 4 | 228 | 1560 | 3.78 | 1197 | 5.39 [5.07..6.17] |
| critic-prog-p16-l15-f19 | 1028 [891..1243] | 3 | 232 | 1311 | 3.97 | 1194 | 5.54 [4.77..7.66] |
| tchigh-pcm170-n10x7-q4 | 922 [844..1005] | 3 | 109 | 1014 | 3.61 | 1052 | 4.78 [4.35..5.82] |
| tchigh-s103-n10x7 | 1614 [1481..2664] | 4 | 112 | 1722 | 3.37 | 1134 | 5.10 [4.93..7.17] |
| tchigh-s149-n12x8 | 2694 [2372..3489] | 4 | 145 | 2822 | 3.50 | 1411 | 6.63 [6.21..8.14] |
| tchigh-s149-n12x8-blobs | 4345 [3232..5176] | 4 | 494 | 4803 | 5.36 | 2189 | 10.36 [9.20..12.01] |
| tchigh-f265-n12x8 | 3488 [3317..5066] | 5 | 154 | 3622 | 3.52 | 1675 | 7.79 [7.39..8.84] |
| priorart-lumagrid-4x3-attr | 318 [308..528] | 3 | 70 | 370 | 4.26 | 1027 | 4.64 [4.42..5.94] |
| priorart-lumagrid-8x6-180b | 4647 [4581..5006] | 3 | 225 | 4858 | 17.03 | 4567 | 22.41 [21.14..23.77] |
| font2-n24 | 8 [6..10] | 108 | 54 | 143 | 2.08 | 551 | 2.27 [2.03..3.24] |
| font2-n96 | 7 [7..9] | 115 | 47 | 142 | 1.80 | 479 | 1.92 [1.77..2.65] |

- In software raster, raster dominates the first frame for every gradient decoder: about 3.3-3.9 ms CPU per 300x200 placeholder (17 ms for lumagrid-8x6) against 0.2 ms for a flat colour. Crossed gradients (sep-d6) need a quarter of that, font2 about half.
- Font2's cost is in layout (container-query style + text shaping), not in `UpdateLayoutTree`.
- 1000 placeholders (200 visible), `out/summary-n1000.tsv`: recalc per element is the same (baseline 577, enc20-prop 285, dct-d10 509, s149 2581, f265 3385, lumagrid-8x6 4762 µs), so it is linear in the number of elements and all of it is paid before the first frame: frame over flat per visible element rises to 7.2 ms (baseline), 5.3 (enc20-prop), 6.7 (dct-d10), 17.7 (s149), 21.3 (f265), 2.0 (sep-d6), 2.7 (font2-n24).

### 3. Same page with CPU throttling 4x (wall time, median of 5)

| method | style µs/el | paint µs/el | main thread over flat µs/el | main thread for 200 | frame over flat ms/el |
| --- | --- | --- | --- | --- | --- |
| ref-datauri-webp-16 | 198 | 172 | 172 | 0.03 s | 0.43 |
| font2-n24 / n96 | 28 / 42 (+ layout 450 / 589) | 336 / 308 | 693 / 790 | 0.14 / 0.16 s | 5.26 / 3.30 |
| tclow-sep-d6 | 835 | 222 | 937 | 0.19 s | 1.92 |
| enc20-fn | 876 | 454 | 1144 | 0.23 s | 5.02 |
| enc20-prop | 1179 | 414 | 1474 | 0.29 s | 4.98 |
| lumagrid-4x3-attr | 1454 | 433 | 1768 | 0.35 s | 6.23 |
| tclow-dct-d8 | 2097 | 951 | 2850 | 0.57 s | 6.56 |
| baseline | 2834 | 464 | 3068 | 0.61 s | 6.84 |
| tclow-dct-d10 | 2505 | 899 | 3308 | 0.66 s | 6.47 |
| tchigh-pcm170-n10x7-q4 | 4303 | 668 | 4771 | 0.95 s | 9.25 |
| critic-prog-p16-l15-f19 | 4764 | 1291 | 5965 | 1.19 s | 9.59 |
| tclow-dct-d16 | 4597 | 1477 | 6042 | 1.21 s | 9.76 |
| tchigh-s103-n10x7 | 7849 | 610 | 8698 | 1.74 s | 12.93 |
| tchigh-s149-n12x8 | 12713 | 889 | 13390 | 2.68 s | 17.75 |
| tchigh-f265-n12x8 | 16854 | 876 | 17570 | 3.51 s | 22.12 |
| tchigh-s149-n12x8-blobs | 16489 | 2605 | 18720 | 3.74 s | 23.42 |
| lumagrid-8x6-180b | 23351 | 1436 | 24817 | 4.96 s | 42.38 |

### 4. Is the cost paid once? No.

`out/analysis-interactions.txt`, 200 placeholders, medians of 3, CPU ms for the whole page.

| event | flat | baseline | enc20-prop | sep-d6 | dct-d10 | dct-d16 | s149-n12x8 | f265 | lumagrid-8x6 | font2-n24 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `<body>` class, non-inherited property: style ms (elements) | 0.1 (1) | 0.06 (1) | 0.07 (1) | 0.08 (1) | 0.08 (1) | 0.06 (1) | 0.06 (1) | 0.07 (1) | 0.07 (1) | 0.07 (1) |
| `<body>` class, inherited `color` | 0.5 (1) | 109 (201) | 53 (201) | 32 (201) | 106 (201) | 308 (201) | 500 (201) | 757 (201) | 1018 (201) | 7.9 (401) |
| `<body>` class, unrelated custom property | 0.4 (1) | 144 (201) | 51 (201) | 37 (201) | 124 (201) | 295 (201) | 500 (201) | 630 (201) | 1029 (201) | 10.9 (401) |
| hover, no `:hover` rule | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| hover, a `:hover{outline}` rule: style ms / raster ms | 0.09 / 1 | 0.68 / 24 | 0.47 / 24 | 0.64 / 7 | 1.3 / 22 | 3.4 / 34 | 4.7 / 18 | 6.0 / 18 | 6.2 / 128 | 0.44 / 18 |
| class added to one placeholder: style ms | 0.07 | 0.68 | 0.54 | 0.48 | 0.95 | 1.59 | 2.62 | 3.17 | 5.58 | 0.33 |
| wheel scroll 5000 px (125 new placeholders): style / paint / raster | 0 / 1.6 / 23 | 0 / 8.2 / 524 | 0 / 10 / 550 | 0 / 4.3 / 175 | 0 / 14 / 517 | 0 / 21 / 588 | 0 / 1.5 / 597 | 0 / 1.4 / 552 | 0 / 22 / 2325 | 0 / 2.4 / 384 |
| resize 1500 -> 1200, fixed boxes: style el / paint / raster | 0 / 0.6 / 3 | 0 / 6.6 / 95 | 0 / 8.4 / 109 | 0 / 3.5 / 25 | 0 / 13 / 90 | 0 / 21 / 101 | 0 / 0.4 / 85 | 0 / 0.4 / 83 | 0 / 27 / 493 | 400 (7.4 ms) / 0.3 / 56 |
| resize, fluid boxes (size changes) | 0 / 1.8 / 9 | 0 / 11 / 113 | 0 / 16 / 160 | 0 / 4.0 / 37 | 0 / 21 / 113 | 0 / 33 / 113 | 0 / 21 / 103 | 0 / 21 / 107 | 0 / 33 / 545 | 400 (12.7 ms, layout 12.7) / 1.3 / 86 |

- **Any change of an inherited property or of any custom property on an ancestor re-runs every decoder on the page at full cost** (same as the initial recalc), without repainting. A flat colour or a data-URI background restyles one element. A site that writes a custom property on `<html>`/`<body>` from JavaScript (theme switch, scroll or viewport variables) pays the whole decode again each time.
- A state change on a placeholder itself (`:hover` rule that matches it, a `loaded` class) re-decodes that element: 0.5-6 ms each.
- Scrolling costs no style; newly exposed tiles are rastered at the same per-placeholder cost as on load. Resizing costs no style (except font2: its `cqw` units restyle everything, cheaply) but re-rasters everything visible; when the box size changes the gradients are re-recorded as well.
- The tchigh decoders with an SVG `filter` also repaint and re-raster the visible tiles on the inherited `color` change (16-22 ms paint, 108-139 ms raster).

Real image on top (`ontop.jsonl`, `ontop2.jsonl`; 100 placeholders, raster CPU ms while scrolling 5000 px; image-only reference 36-44 ms):

| | placeholder only | + opaque JPEG | + JPEG, after a forced repaint | + JPEG, attribute removed | + PNG with alpha |
| --- | --- | --- | --- | --- | --- |
| baseline | 315 | 287-334 | 22-25 | 26 | 269 |
| tclow-dct-d10 | 250 | 244-312 | 23-29 | 29 | 253 |
| tchigh-s149-n12x8 | 282 | 295 | not run | 36 | 245 |
| tclow-sep-d6 | 81 | 114 | not run | 24 | 90 |
| font2-n24 | 172 | 197 | not run | (test page invalid) | 166 |

- The placeholder normally **keeps being painted and rastered under a loaded opaque JPEG**. Chromium can drop an `<img>` background under an opaque image, but it only did so after the element was repainted once the image had been decoded (one early single run showed the dropped state, 54 ms; all batch runs and a reload showed it kept). Under an image with alpha it is always painted.
- Removing the attribute on load reliably stops it and costs 0.7-1.8 ms of recalc per 100 elements plus one re-raster of the visible tiles. It also takes the element out of the "re-decode on ancestor change" set.
- The display-list op count was not measured (`LayerTree.layerTreeDidChange` never fired in the headless shell); the conclusion rests on raster time.

### 5. Off-screen elements (1000 placeholders, 30 visible; `offscreen.jsonl`, medians of 2)

| | plain: style ms at load (elements) | cv-group at load | cv-group during 5000 px scroll | cv-self at load / scroll | `loading=lazy` at load |
| --- | --- | --- | --- | --- | --- |
| flat | 5 (1007) | 1.3 (126) | 1.3 (133) | 11 (1082) / 2 (205) | 4 (1007) |
| baseline | 646 (1007) | 41 (124) | 80 (133) | 732 (1084) / 93 (205) | 797 (1007) |
| enc20-prop | 259 (1007) | 26 (124) | 43 (133) | 265 (1084) / 45 (205) | 268 (1007) |
| tclow-sep-d6 | 174 (1007) | 19 (124) | 29 (133) | 279 (1084) / 46 (205) | 222 (1009) |
| tclow-dct-d10 | 542 (1007) | 40 (124) | 88 (133) | 563 (1082) / 115 (205) | 607 (1007) |
| tchigh-s149-n12x8 | 2703 (1007) | 213 (124) | 416 (133) | 2936 (1037) / 772 (250) | 3084 (1007) |
| font2-n24 (layout ms) | 86 | 13 | 20 | 14 / 22 | 81 |

- All of the recalc is paid up front for every element in the document, visible or not. Paint is limited to the cull rect and raster to tiles near the viewport.
- `content-visibility:auto` on a **container** (here groups of 25 with `contain-intrinsic-size`) defers it: 124 instead of 1007 elements at load, first frame 213 ms instead of 962 ms for the baseline. The cost then lands in the scroll (40-80 ms chunks for baseline/dct-d10, 200-400 ms for s149).
- `content-visibility:auto` on the placeholder itself does not defer anything and adds a second recalc when the element comes near the viewport.
- `loading="lazy"` defers nothing.

### 6. Memory (1000 placeholders, viewport 1500x1200, after two forced GCs; `memory-n1000.jsonl`, medians of 2)

Renderer private footprint from the memory-infra dump, per placeholder over the flat-colour page (20.3 MB):

| method | KB per placeholder | renderer footprint MB | mostly in |
| --- | --- | --- | --- |
| ref-datauri-webp-16 | 1.4 | 21.7 | |
| tclow-sep-d6 | 22.6 | 42.4 | blink_gc |
| enc20-fn | 24.2 | 43.9 | blink_gc |
| lumagrid-4x3-attr | 34.0 | 53.5 | blink_gc |
| enc20-prop / baseline | 39.2 / 44.2 | 58.7 / 63.5 | blink_gc (37 MB) |
| font2-n96 / n24 | 40.2 / 41.5 | 59.6 / 60.8 | malloc |
| tclow-dct-d8 / d10 / d16, critic-prog | 48.2 / 51.8 / 57.1 / 56.8 | 67-76 | blink_gc (40 MB) |
| tchigh-pcm170 / s103 / s149-blobs | 105.9 / 120.2 / 109.5 | 124-138 | malloc 79-81 MB (filter variants) |
| tchigh-f265 / s149-n12x8 | 150.7 / 166.3 | 168 / 183 | malloc 84 + blink_gc 70-78 |
| lumagrid-8x6-180b | 162.8 | 179.3 | blink_gc 141 MB |

cc tile memory (9.0-11.3 MB) and the GPU-process footprint (19.2-19.3 MB) are the same for every method: with software tiles, tile memory depends on the viewport, not on the content. GPU texture memory could not be measured (no GPU).

### 7. The labs' claims

| claim | verdict | measured |
| --- | --- | --- |
| baseline about 115-125 µs recalc per element | refuted as a per-image cost | 533 [513..622] µs with unique payloads; 60-91 µs only when payloads repeat |
| tclow blob decoders 307-904 µs, "3-8x the baseline" | numbers confirmed, comparison refuted | dct-d8 429, dct-d10 504, dct-d16 1357 [920..1613] (972 in the n1000 batch): d8/d10 cost 0.8-0.95x the shipped decoder, d16 1.7-2.5x |
| tchigh 1.1-3.4 ms | confirmed, upper end slightly higher | s103-n10x7 1.61, s149-n12x8 2.69, f265-n12x8 3.49, s149-n12x8-blobs 4.35 [3.23..5.18] (3.22 at n1000), pcm170 0.92 |
| `@property` cuts the shipped decoder's recalc 2.3x | confirmed | 533 -> 247 µs = 2.2x (2.25x on minima, 2.0x at n1000, 2.4x wall under 4x throttling). It does not shorten the unthrottled first frame (4.15 vs 4.14 ms/el, raster-bound); under 4x throttling 6.84 -> 4.98 ms/el |
| font2 0.9-1.2 ms total per placeholder | partly | main thread 0.14 ms/el over flat (matches their 30 ms / 200); to the completed frame 1.9-2.3 ms/el over flat at 300x200 on 2 cores (their boxes were 240x160, 0.64x the area) |
| lumagrid-8x6-180b about 1.1 ms recalc (the labs' reference) | refuted | 4.65 ms with unique payloads |
| enc20-fn 167-178 µs | confirmed | 248 [176..362], 203 [175..248] at n1000 |

Inferred, not re-measured: the labs' "first-frame" and "repaint" columns time `setContent -> 2 rAF -> screenshot`. In my traces a screenshot (and several rAFs) returned while the tree with the placeholders was still waiting for raster, so those columns probably do not contain the raster of the placeholders. I did not rerun their scripts.

### 8. Cutting the recalc of `lab-tclow-dct-d10` without changing pixels: no real gain

`opt/variants.mjs`; identity = byte-identical screenshots for 300 unique payloads x 3 box shapes at DPR 1 and 2. Timing = paired A/B inside one renderer (`opt/ab.mjs`, 400 elements, 33 samples each).

| variant | pixels | recalc µs/el median (min) | vs original |
| --- | --- | --- | --- |
| original | | 468 (401) | |
| v1: `background-image` + constant `background-position` list + separate colour function instead of the shorthand | identical | 470 (421) | 0.99x (0.95x) |
| v2: v1 + pass-through locals removed (`--L4`, `--A0`) | identical | 434 (383) | 1.08x (1.05x) |
| v3: v2 + `a b` tail hoisted into one untyped local | identical | 469 (388) | 1.00x (1.03x) |
| v4: 30 registered `@property` numbers on the element instead of typed function defaults (+1.8 kB) | identical | 433 (373) | 1.08x (1.07x) |
| payload parameter typed as `<number>` (`v0n`, `v1n`) | **broken** (20 M channel values differ, max 184) | | |

Everything is within noise of the original (at most 8%). A second timing by page load (9 reps) agrees on the minima (orig 473, v1 480, v2 453, v3 445, v4 431).
Ablation (same harness, not decoders): the 30 dequantisation locals alone cost about 90 µs, with the five row calls 190-204, with the 30 gradient strings built 314-395, with the background parsed and applied 419-508. The cost is spread over four stages of similar size, so no single rewrite removes much. A registered `<color>` per node was not tried: each node colour is used once in this decoder.

## Which methods are cheap enough for hundreds of images on a mid-range phone

Yardstick: main-thread time for 200 placeholders at 4x CPU throttling, paid before the first frame and again on every inherited or custom-property change on an ancestor. Raster on a phone GPU was not measurable here.

- Cheap enough (under 0.4 s per 200): flat colour, 16 px WebP data URI (0.03 s), lab-font2-n24 / n96 (0.14-0.16 s, 41 KB each), lab-tclow-sep-d6 (0.19 s, also a quarter of the raster), lab-enc20-fn (0.23 s), lab-enc20-prop (0.29 s), lab-priorart-lumagrid-4x3-attr (0.35 s).
- Borderline, the level lquip ships today (about 0.6 s per 200): baseline (0.61 s), lab-tclow-dct-d8 (0.57 s), lab-tclow-dct-d10 (0.66 s). Usable for hundreds of images only with `content-visibility:auto` on containers, or with the attribute removed on load.
- Not cheap enough: lab-tchigh-pcm170-n10x7-q4 (0.95 s), lab-critic-prog-p16-l15-f19 (1.19 s), lab-tclow-dct-d16 (1.21 s), lab-tchigh-s103-n10x7 (1.74 s), lab-tchigh-s149-n12x8 (2.68 s), lab-tchigh-f265-n12x8 (3.51 s), lab-tchigh-s149-n12x8-blobs (3.74 s), lab-priorart-lumagrid-8x6-180b (4.96 s). The tchigh family also holds 106-166 KB of renderer memory per placeholder.

## Not done

- GPU raster and GPU/texture memory (headless software only).
- DPR 2-3 and phone-sized viewports (raster scales with device pixels; not measured).
- Display-list op counts for the image-on-top case.
- `ontop` forced-repaint variant only for baseline and dct-d10; off-screen and image-on-top tests only for a subset of methods (listed in the tables).
- Firefox / Safari.
