# tchigh-report: audit of bench/lab/tchigh

Independent check of the multi-number transform codec (`bench/methods/lab-tchigh-*.mjs`), whose author left no
report. The write-up is `bench/lab/tchigh/README.md`; this file lists what was run. Chromium 158 through Playwright,
shared 4-CPU machine. Nothing in `gen.mjs`, `lib.mjs` or the method files was changed.

| script | what it does | output | result |
|---|---|---|---|
| `rerun.sh`, `rerun-rest.sh` | `bun bench/run.mjs` for all 21 methods on the corpus and the 19 with holdout results | `rerun-*.out` | every line identical to the lab's `harness-corpus.out` / `harness-holdout.out`; for the 10 listed methods 980 per-image scores and payloads identical to the lab's `bench/out` files (copies in `orig/`) |
| `nocache.mjs` | re-encodes 8 images (4 corpus, 4 holdout) of s149-n12x8, f265-n12x8, pcm170-n10x7-q4 without the disk cache | `nocache.out` | 24/24 payloads equal the recorded ones; 144 / 475 / 141 ms per encode |
| `exact.mjs` | field indices and split words read back from Chromium through registered custom properties, against the JS model; word ranges; sorted split on raw lists | `exact.out`, `exact.json` | 10 configs, 6,088 payloads (edge, 300 random, 98 recorded each), 420,749 field values, 0 mismatches; words up to 8,996,976,788,373,503. Sorting costs 0.28 to 0.53 bits. Three-number lists starting with their largest number decode wrongly (2 of 6 orders) |
| `render.mjs` | node colours with the filter off, and full renders, against the JS model | `render.out`, `render.json` | node colours: mean 0.23 to 0.39, max 1.12 of 255. Full render, cells: mean 0.87 to 1.59, max 11 to 18, 1.7 to 7% of values off by more than 4 (192 px); blobs: mean 0.57 to 0.80, max 6.4, 0.03% |
| `where.mjs` | the same at 384x256, edge band against interior | `where.out` | cells: mean 0.74 to 1.02, max 7.9 to 9.5, nearly uniform |
| `inject.mjs` | 25 hostile or malformed attribute values per carrier, requests intercepted | `inject.out` | function carrier: attribute is the `background` value (colours, gradients, other `@function`s, `var()`, `attr()` all work; URLs refused, no request). Sorted carrier: only lists of numbers paint anything |
| `loaded.mjs` | does a loaded image pass the cells filter unchanged | `loaded.out` | opaque image: max difference 0. Transparent parts keep showing the placeholder (cells and blobs) |
| `bench/lab/tchigh/frontier.mjs` | critic's `wire.mjs` for all tchigh methods + the critic's list, frontiers | `bench/lab/tchigh/frontier.json`, `wire-*.out`, `frontier.out` here | tchigh is on the dE/brotli-11 frontier from 17.3 to 41.3 B per image (corpus; holdout 16.8 to 40.9); nothing between 10.3 and 17 B |
| `rungs.mjs` | sorted list against `--q(…)` on the wire; pcm against the DCT ladder at equal dE | `rungs.out` | carriers within ±0.3 B br11; pcm needs +4.3 to +10.0 B per image (14 to 38%), total bytes smaller with pcm below 182 to 472 images |
| `bench/lab/tchigh/perf.mjs` (lab's script) | recalc / first frame / repaint, 200 placeholders, 10 listed methods + references | `perf-a.out` | recalc 1083 to 3117 µs (DCT), 637 to 828 µs (pcm), baseline 112 to 115; within 6% of the recorded values except pcm211 (828 against 944) |
| `cost.mjs` | stylesheet anatomy and recalc by stage (generator debug variants) | `cost.out` | DCT: 54 to 62% of the brotli bytes are per-field dequantisation; 50 to 59% of recalc is the strip functions. pcm: 75% of recalc is the per-node expression |
| `bench/lab/critic/metrics.mjs` (critic's script) | chroma, cast, spurious structure etc. | `metrics-*.out` | chroma error 2.33 → 2.12 from 96 to 265 bits (WebP-16: 1.77); pcm q4 spurious structure 2.04 to 2.64 against 1.32 to 1.75 for DCT |
| `gap.mjs` | model-side estimate (no browser) of shorter two-number configs | `gap.out` | 12+13 digits: about 7.24 at 15.8 B br11; 10+11: 7.53 at 13.8 B; 9+10: 7.66 at 12.5 B. Not harness results |
| `tables.mjs` | README tables from the measured files | `tables.out` | |

Not tested: any engine other than Chromium 158; a content security policy that blocks `data:` in `filter`; `data-l`
instead of `l`; the cause of the cells render / model difference; recalc of the eleven methods outside the audit list
(the lab's recorded values are quoted for those); `lab-chromahi-*` methods that another audit was producing at the
same time are not in the frontier.
