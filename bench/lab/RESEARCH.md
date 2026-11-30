# Research sweep: raw findings

Generated from the structured reports of six research agents. Every claim carries a verification status; "verified-in-chromium" means it was run in the bundled Chromium 158. Nothing was tested in Firefox or Safari.

## Data carriers (`bench/lab/carriers/`)

All claims below were run in the bundled Chromium 158 unless marked otherwise; Firefox and Safari were not tested. The main result is that the shipped 20-bit limit is not a Chromium limit: a decimal number substituted as raw tokens is evaluated in float64 and carries 53 exact bits. That holds for an unregistered custom property, for `attr(x type(*))`, and for an untyped `@function` argument. Any typed `<number>` path (`@property`, `attr(type(<number>))`, typed function argument) is serialised to 6 significant digits, which matches Lean Rada's reported ±999,999 limit; typed `<integer>` clamps to int32. `attr(l type(*))` on an arbitrary attribute replaces `style="--lqip:…"`: the baseline's pixels (max channel diff 1) cost 10.0 B/img instead of 21.1, and a `@function` decoder is 864 B raw / 330 B brotli instead of 5581 / 511. For more than 53 bits, one attribute can hold `A,B` or `A,B,C` in ascending order, split exactly with `min()` / `clamp()` / `max()`; or the attribute can hold a function call, `l="--q(a,b,c,…)"`, whose arguments the decoder's `@function` receives already comma-split. A list held in a variable does not split into function arguments. Hex colours give 32 exact bits per `#rrggbbaa`, sliceable per nibble inside relative colour syntax, but channel values cannot leave colour functions. The payload can also be pasted straight into a gradient: `l="60deg,#abc,#def,#123,#456"` with a 48-byte decoder scores dE 9.82 at 29 B. The same pixels packed as one mixed-radix decimal cost 19.4 B (baseline: dE 13.60 at 21.1 B); a 3-number list drives a least-squares-fitted 4x3 colour-blob grid to dE 8.62 at 53.3 B (4x3 oracle 8.42). On the wire the carrier radix matters much less than raw bytes suggest: under brotli-11 decimal costs about 1.2-1.5x entropy against 1.1-1.4x for base64, and attribute-name boilerplate compresses away. Decoder cost: untyped colour values are re-evaluated at every use, so type colour arguments `<color>` (2.5x faster) and never type numbers.

### Findings

#### Raw-token numbers are float64: 53 exact bits per decimal literal

*Status: verified-in-chromium*

With the payload in an unregistered custom property (`style="--n:9007199254740991"`), bit and field extraction by `mod(round(down, N / D), M)` is exact for every N < 2^53 and fails at 54 bits. All 53 single-bit extractions were correct for 6 values per width; 3000 random mixed-radix extractions (N in [2^52, 2^53), arbitrary divisors including powers of 10 and adversarial exact multiples, radix 2-1001) gave 0 errors. Radices need not be powers of two. Scientific notation, a leading `+`, leading zeros, negatives (`mod(-5,4)` = 3) and 16-digit fractions all parse exactly, but none adds density over a plain integer: about 3.32 bits per digit, 16 digits for 53 bits.

**Evidence.** /home/user/lquip/bench/lab/carriers/p01-precision.cjs (bit sweep 20-64 bits), p02-number-forms.cjs, p09-mixedradix.cjs (0/3000 errors), p07-pixels.cjs (0/1378 bit errors read back from screenshot pixels).

**Impact.** 2.65x the shipped payload (53 vs 20 bits) for 9 more digits. One 16-digit number holds a 12-way angle plus four 12-bit colours, or about 5 colours at 10 bits.

```css
/* field k of a mixed-radix number: D = product of earlier radices, M = this radix */
--field: mod(round(down, var(--n) / D), M);
```

**Caveats.** Chromium only as tested. Firefox is reported to use f32 in calc trees (about 24 bits) per a CSSWG thread and Mozilla bugs; Safari not checked. The shipped -2^19 offset is unnecessary in Chromium and costs a `-` byte about half the time.

#### Any typed <number> path destroys precision (6 significant digits); <integer> clamps to int32

*Status: verified-in-chromium*

A number that passes through `@property … syntax:"<number>"`, `attr(x type(<number>))`, or a `@function` parameter typed `<number>` is serialised to 6 significant digits before reuse: 1048575 computes to `1.04858e+06`; a 7-digit value already has a wrong low bit while a 6-digit value is correct. The `<integer>` equivalents are exact only up to 2^31-1 and clamp above it. Registering only the output property is harmless.

**Evidence.** p01-precision.cjs (registered `--n` as `<number>` fails at 20 bits; as `<integer>` fails at 32), p02-number-forms.cjs (serialisation dump), p03b-function.cjs (typed function args), p04-attr.cjs and p06-lists.cjs (`attr type(<number>)`: 999999 ok, 9999999 wrong).

**Impact.** Explains Rada's '±999,999, then rounded to tens' observation. Design rule: keep every numeric carrier and intermediate untyped; use `attr(l type(*))`, never `type(<number>)`.

```css
--n: attr(l type(*));              /* exact, 53 bits */
--n: attr(l type(<number>));       /* WRONG: 6 significant digits */
@function --f(--n, --d, --m) { result: mod(round(down, var(--n) / var(--d)), var(--m)); }   /* untyped args: exact */
```

#### attr(l type(*)) replaces the style attribute: same pixels at 10.0 B/img instead of 21.1

*Status: verified-in-chromium*

`attr()` works on any attribute name (`l`, `data-l`, `title`, `width`), quoted or unquoted, and `type(*)` substitutes raw tokens like `var()`. The baseline's 20-bit payload as `l="123456"` renders the same picture (max channel difference 1/255) with dE 13.60 at 10.0 B/img against 21.1 B. `attr(width type(<number>)) / attr(height type(<number>))` gives the aspect ratio for free (1.5 for 1200x800), and `if(style(--r < 1): …)` can branch on it.

**Evidence.** `bun bench/run.mjs lab-carriers-attr20` gives dE 13.60, ssim 0.230, 10.0 B/img; /home/user/lquip/bench/lab/carriers/pixdiff.mjs against baseline gives max channel diff 1. p04-attr.cjs and p12-misc.cjs cover names, quoting and width/height.

**Impact.** Saves 11 bytes per image at zero fidelity cost. Per-image overhead by carrier: `style="--lqip:N"` 15 B, `style="--l:N"` 12 B, `data-l="N"` 9 B, `l="N"` 4 B, unquoted `l=N` 2 B. A portrait/landscape layout switch costs no payload.

```css
[l]{--n:attr(l type(*)); background: … }
/* aspect ratio for free */
--r: calc(attr(width type(<number>)) / attr(height type(<number>)));
--portrait: if(style(--r < 1): 1; else: 0);
```

**Caveats.** A bare `l` attribute is not conforming HTML (use `data-l`, +5 B) but parses everywhere. Typed `attr()` shipped in Chrome 133; search results conflict on Firefox (caniuse says unsupported, a Mozilla bug says `<number>` parsing was fixed for 148) and did not settle Safari. Chromium does not allow attr()-derived values in `url()`.

#### More than 53 bits in one attribute: min/clamp/max split, or a function call in the markup

*Status: verified-in-chromium*

(a) A comma list in one attribute or custom property splits exactly with standard math functions: for an ascending `A,B,C`, `min(list)` = A, `clamp(list)` = B, `max(list)` = C, each at full 53-bit precision. (b) The attribute can itself be a custom-function call, `l="--q(A,B,#0f0)"` with `background:attr(l type(*))`; the decoder's `@function --q(--a,--b,--c)` receives the arguments already split and can return a whole multi-layer background. Also works as `style="--l:--q(1,2,3)"`. (c) A list held in a variable does not split: `--f(var(--l))` and `--f(attr(l type(*)))` pass it as a single argument.

**Evidence.** p06-lists.cjs (computed values), p07-pixels.cjs (both forms on `<img>`, 53 bits per number, 0/1378 pixel bit errors), and end to end in `lab-carriers-blob4x3` (three ascending numbers in one attribute).

**Impact.** An extra number costs 1 byte (comma) instead of 5 (` m=""` or `;--m:`). Asymptotic density is 53 bits per 17 bytes = 3.1 bits/byte. The sorted form costs about 2 bits per number for ordering; the function-call form costs 5 fixed bytes, has no ordering constraint and no limit on argument count.

```css
/* markup: <img l="A,B,C">  with A<B<C */
[l]{--x:min(attr(l type(*)));--y:clamp(attr(l type(*)));--z:max(attr(l type(*)))}

/* markup: <img l="--q(A,B,#0f0)"> */
@function --q(--a,--b,--c){ result: <any background built from var(--a), var(--b), var(--c)>; }
[l]{background:attr(l type(*))}
```

**Caveats.** To keep the list ascending without disturbing `mod()` extraction, number j needs an offset that is a multiple of its own radix product; /home/user/lquip/bench/lab/carriers/pack.mjs does this (`packFields(…, {sorted:true})`). `@function` shipped in Chrome 139; not in Safari or Firefox per caniuse snapshots.

#### Hex colours: 32 exact bits per #rrggbbaa, nibble-sliceable, but confined to colour functions

*Status: verified-in-chromium*

`rgb(from var(--l) calc(round(down, r / 16)) calc(mod(r, 16)) …)` recovers both nibbles of r, g, b and of alpha (`round(alpha * 255)`) exactly for all 256 byte values. Channel maths can mix in ordinary numbers. Channel keywords are invalid outside the relative colour function, so there is no colour-to-number path: hex bits can only produce colours, never geometry. `attr(l type(<color>))` works; `#attr(…)` concatenation does not. Unclamped `color(srgb A B C)` channels are float32 (2^24+1 loses its low bit).

**Evidence.** p05-hex.cjs (0 mismatches over 256 values for high/low nibbles, alpha and single-bit tests), p04-attr.cjs, p06-lists.cjs (float32 channel test).

**Impact.** Density is `#rrggbbaa,` = 10 B per 32 bits (3.2 bits/byte) against decimal's 3.1, so no real gain over decimal, and decimal can also drive geometry. Hex is still the simplest carrier when the payload is literally colours.

```css
--hi: rgb(from var(--l) calc(round(down, r / 16) * 17) calc(round(down, g / 16) * 17) calc(round(down, b / 16) * 17) / 1);
--lo: rgb(from var(--l) calc(mod(r, 16) * 17) calc(mod(g, 16) * 17) calc(mod(b, 16) * 17) / 1);
--a8: rgb(from var(--l) calc(round(alpha * 255)) 0 0 / 1);
```

#### Zero-decode payload: the attribute is the gradient's argument list

*Status: verified-in-chromium*

`l="60deg,#abc,#def,#123,#456"` with the 48-byte decoder `[l]{background:linear-gradient(attr(l type(*)))}` renders a least-squares-fitted 4-stop gradient at the best of 12 angles. Measured over the 48-image corpus: 2 stops dE 11.40 at 19.0 B; 3 stops 10.19 at 24.0 B; 4 stops 9.82 at 29.0 B; 5 stops 9.54 at 33.8 B; 6 stops 9.36 at 39.0 B. Two crossed stop lists in two attributes (3+3 colours) reach 9.82 at 52.1 B and a conic ring of 6 plus a radial centre reaches 9.72 at 43.0 B, so one-dimensional and ring models plateau near 9.4-9.8.

**Evidence.** `bun bench/run.mjs lab-carriers-lin2` … `lin6`, `lab-carriers-cross33`, `lab-carriers-polar6`; substitution mechanics in p11-stoplists.cjs (linear, conic, `in oklab`, per-layer `background-position` lists).

**Impact.** A 4-stop gradient beats the 3x2 oracle (9.97) and the baseline (13.60 at 21.1 B) with almost no decoder. It suggests the baseline loses mostly on colour precision (8-bit base colour), not spatial resolution. Getting below about 9.3 needs a true 2-D model.

```css
[l]{background:linear-gradient(attr(l type(*)))}
/* two crossed lists; m uses #rgba with alpha nibble 8 */
[l]{background:linear-gradient(attr(m type(*))),linear-gradient(attr(l type(*)))}
```

**Caveats.** Hex3 text costs 5 B per 12-bit colour (2.4 bits/byte); packing the same values as decimal is a third smaller (next finding). SSIM for 2 stops (0.200) is below the baseline's 0.230.

#### Mixed-radix decimal packing: same pixels as the hex stop list for a third fewer bytes

*Status: verified-in-chromium*

Packing a 12-way angle index plus K colours of 16x16x16 sRGB levels into one decimal number gives pixel-identical output to the hex stop-list version (max channel diff 0). Measured: K=2 dE 11.40 at 12.3 B; K=3 dE 10.19 at 15.6 B; K=4 dE 9.82, ssim 0.297, psnr 16.78 at 19.4 B. Decoders are 355-406 B raw / 176-200 B brotli.

**Evidence.** `bun bench/run.mjs lab-carriers-lindec2|3|4`; `bun bench/lab/carriers/pixdiff.mjs lab-carriers-lin4 lab-carriers-lindec4` gives 0 differing samples. Factory in /home/user/lquip/bench/lab/carriers/lindec.mjs, packer in pack.mjs.

**Impact.** lindec4 is better than the baseline on every measured axis: 19.4 B against 21.1 B, dE 9.82 against 13.60, ssim 0.297 against 0.230, psnr 16.78 against 14.43, decoder 200 B brotli against 511.

```css
@function --f(--n,--d,--m){result:mod(round(down,var(--n)/var(--d)),var(--m))}
@function --c(--n,--d){result:rgb(calc(--f(var(--n),var(--d),16)*17) calc(--f(var(--n),calc(var(--d)*16),16)*17) calc(--f(var(--n),calc(var(--d)*256),16)*17))}
[l]{--n:attr(l type(*));background:linear-gradient(calc(mod(var(--n),12)*15deg),--c(var(--n),12),--c(var(--n),49152),--c(var(--n),201326592),--c(var(--n),824633720832))}
```

**Caveats.** 12-bit sRGB per colour was not tuned; a perceptual quantiser at about 10 bits would probably fit a fifth stop into the same number (untested).

#### Three-number list driving a 2-D grid: 4x3 colour blobs at dE 8.62 for 53.3 B

*Status: verified-in-chromium*

`l="A,B,C"` (three ascending numbers, each under 2^51 of payload) carries twelve 12-bit colours plus a 9-bit base colour, with one base channel slotted into each number's spare radix-8. The render is the baseline's radial kernel with normal compositing, with colours fitted by least squares against the exact compositing model. Measured: 4x3 gives dE 8.62, ssim 0.368, psnr 17.59 at 53.3 B (decoder 1289 B raw / 363 B brotli); 3x3 gives 9.01 at 53.3 B; 3x2 gives 10.04 at 36.2 B.

**Evidence.** `bun bench/run.mjs lab-carriers-blob4x3|blob3x3|blob3x2`; factory in /home/user/lquip/bench/lab/carriers/blobgrid.mjs.

**Impact.** Shows that about 160 bits in one attribute work end to end on a plain `<img>`, and that fitted blobs come within 0.2 dE of the unquantised bicubic 4x3 oracle (8.42). Any stack of fixed-alpha layers is linear in its colours, so the encoder can always solve for the optimum.

**Caveats.** blob3x2 at 36 B is dominated by lindec4 at 19 B. Colour depth and kernel radius are untuned. The base colour is only 8 levels per channel.

#### @function shrinks decoders; typing decides the recalc cost

*Status: verified-in-chromium*

The baseline decoder rewritten with `@function` is 864 B raw / 330 B brotli against 5581 / 511, with pixels equal within 1/255. Recalc cost over 1000 unique placeholders: baseline 476 ms, the `@function` rewrite 412 ms, lindec4 84 ms, the zero-decode stop list 7 ms. For the 4x3 blob decoder: untyped colour argument 1613 ms; `--k(--c <color>, --p)` 649 ms; `@property`-registered `<color>` values with unrolled gradients 400 ms (but 6923 B raw / 587 B brotli); unregistered and unrolled 1012 ms. All five variants are pixel-identical.

**Evidence.** /home/user/lquip/bench/lab/carriers/p13b-perf-variants.mjs (CDP `RecalcStyleDuration`, best of 3). p13-perf.mjs is the earlier version, which reuses 48 payloads; its low baseline figure (25 ms) comes from that repetition, which I attribute to Chromium caching identical inline styles.

**Impact.** Untyped values are token streams re-evaluated at every `var()` use, and a blob uses its colour 10 times. Rule: type colour parameters `<color>` (computed once, no precision issue) and keep numeric parameters untyped. `@function` itself is not slower than the unrolled baseline.

```css
@function --k(--c <color>, --p){ result: radial-gradient(37.5% 50% at var(--p), var(--c), rgb(from var(--c) r g b/.98) 10%, …, #0000); }
```

#### On the wire, carrier radix and attribute boilerplate matter far less than raw bytes suggest

*Status: verified-by-computation*

Marginal bytes per image on a 60-image HTML page with random payloads, at 53 / 128 / 212 bits. Brotli-11: `l="DEC,…"` 9.7 / 21.1 / 32.8; `style="--l:DEC,…"` 9.9 / 21.4 / 33.0; hex8 list 11.7 / 20.6 / 34.3; base64 string 9.1 / 18.9 / 29.6. Gzip-9: decimal 12.3 / 25.9 / 39.8 against base64 10.7 / 20.9 / 32.0. Brotli-5: decimal 11.7 / 27.0 / 41.8 against base64 9.1 / 19.3 / 30.1. The `style="--l:` versus `l="` difference (8 raw bytes) shrinks to 0.2 B or less compressed.

**Evidence.** /home/user/lquip/bench/lab/carriers/p10-wire.mjs (node zlib gzip and brotli, average of 4 random pages per cell).

**Impact.** A string carrier's 2x raw advantage over decimal becomes 7-11% under brotli-11, 15-24% under gzip-9 and 28-40% under brotli-5. The harness counts raw bytes only, so it overstates the benefit of exotic dense carriers and of short attribute names. Raw size still matters for DOM and parse size.

#### Lookup tables: selectors, if(style()), paused keyframes

*Status: verified-in-chromium*

Three ways to map a payload field to arbitrary values all work. (a) Attribute-substring selectors (`[l^="a"]`, `[l$="x"]`) only see prefixes, suffixes or position-free substrings, so k characters need alphabet^k rules. (b) `if(style(--i = 3): …)` chains work on computed numbers with `=`, `<`, `>=`; the `style(--i: 3)` colon form fails when `--i` is an unresolved `mod(…)` expression. (c) A paused animation with `animation-delay: calc(index * -1s)` reads `@keyframes` as a table for registered `<color>` and `<number>` properties (8/8 entries exact).

**Evidence.** p12-misc.cjs (selectors, container style query), p14-lut.cjs (keyframes and `if()`), p06-lists.cjs (`if()` on idents and range queries).

**Impact.** Enables decoder-side codebooks (palettes, kernel shapes) indexed by a few payload bits. Selectors are a poor bulk carrier: I estimate 3 bits/byte at best. Estimated decoder growth is about 16 B per keyframe entry and about 22 B per `if()` branch.

```css
@keyframes lut{0%{--c:#f00}12.5%{--c:#0f0} … }
.a{animation:lut 8s linear paused both;animation-delay:calc(mod(attr(l type(*)),8)*-1s);background:var(--c)}
--c: if(style(--i = 0): #f00; style(--i = 1): #0f0; else: #000);
```

**Caveats.** The bits/byte and per-entry byte figures are estimates, not measured. The keyframe table puts a paused animation on every placeholder and interpolates between entries for fractional indices.

#### Child elements as render cells: `<p>` costs 3 bytes and indexes the parent's payload

*Status: verified-in-chromium*

Inside a wrapper, `<p><p><p>…` creates sibling elements at 3 bytes each (the start tag auto-closes the previous one). Each child can pull its own field from the inherited 53-bit payload with `pow(8, sibling-index() - 1)`: 17 children recovered all 17 base-8 digits exactly. `attr()` on a child reads the child's own attributes, so the parent must re-export the payload as an inherited custom property.

**Evidence.** /home/user/lquip/bench/lab/carriers/p08-sibling.cjs.

**Impact.** Not a data carrier, but a cheap way to get per-cell elements (own blur, mask or blend mode) with a single decoder rule. It needs a wrapper `<div>`, so the placeholder no longer lives on the `<img>` itself.

```css
.q{--n:attr(l type(*))}
.q>*{--v:mod(round(down,var(--n)/pow(8,sibling-index() - 1)),8)}
```

**Caveats.** `sibling-index()` is Chromium-only as far as I know (not checked this session).

#### Payload hidden in the fraction of width/height

*Status: verified-in-chromium*

`height="800.000000123"` still lays out at exactly 800 px, while `attr(height type(*))` exposes the fractional digits to CSS (123 recovered). `width="1200.123456"` also works but shifts layout to 1200.109 px.

**Evidence.** p12-misc.cjs (`fr` and `fr2` cases).

**Impact.** I estimate about 30 bits with no new attribute, saving 2-3 raw bytes against `l="…"`. A curiosity; not recommended.

**Caveats.** Precision is shared with the integer part, so capacity varies per image. Tools that rewrite width/height would break it.

#### Font-decoded string carrier (about 6.5 bits/byte): not built

*Status: reasoned-only*

The only route I found to more than 4 bits per character is text: put a base-92 string in an attribute, render it with `content: attr(l)` in a pseudo-element using a shared COLR font whose glyphs are coloured cells, wrap it into a grid and blur it. CSS has no way to index into a string, and selector tables are exponential.

**Evidence.** Not built: no font tooling is installed and the wire measurements in p10-wire.mjs shrink the benefit to roughly 10% under brotli-11.

**Impact.** Twice the raw density of decimal, but it needs a wrapper or pseudo-element (not available on `<img>`), a font embedded in the stylesheet, and fixed per-glyph palettes. Low priority.

#### No prior art found for these carriers; Rada's article anticipates typed attr()

*Status: from-source-only*

Rada's article (30 Mar 2025) reports a ±999,999 custom-property limit, settles on 20 bits, says it is 'waiting for attr() Level 5' and proposes `attr(lqip type(<number>))`. My measurements show that exact form would be capped at 6 digits in Chromium, whereas `type(*)` gives 53 bits. A web search found no published CSS-only LQIP using `attr()`, `@function`, hex slicing or list splitting.

**Evidence.** https://leanrada.com/notes/css-only-lqip/ (fetched and summarised); one web search for alternatives.

**Impact.** These carrier techniques appear to be new relative to published work, as far as one search can show.

### Candidate methods proposed

#### lindec: one decimal number carrying a fitted K-stop linear gradient (built)

Markup is `<img l="N">`, with N under 2^53 in mixed radix: angle index (radix 12, 15 degree steps), then K colours at radix 4096 (16 levels per sRGB channel). The decoder reads `attr(l type(*))`, extracts fields with `--f(n,d,m) = mod(round(down,n/d),m)`, and renders `linear-gradient(angle, c1..cK)`. The encoder tries 12 angles and solves the stop colours by least squares in gamma-sRGB. Files: bench/methods/lab-carriers-lindec{2,3,4}.mjs, bench/lab/carriers/lindec.mjs.

- Per-image bytes: 12.3 (K=2), 15.6 (K=3), 19.4 (K=4), measured; about 2 B less with an unquoted attribute.
- Expected quality: Measured: dE 11.40 / 10.19 / 9.82 for K = 2 / 3 / 4; K=4 has ssim 0.297 and psnr 16.78. K=4 beats the 3x2 oracle (9.97) and the baseline (13.60 at 21.1 B). One-dimensional models plateau near 9.3 (6 hex stops: 9.36).
- Risks: Chromium only (typed `attr()`, `@function`, float64 calc). A single gradient looks plainer than blobs and has low SSIM on images with 2-D structure. Colour depth is untuned.

#### sorted-list blob grid: l="A,B,C" carrying WxH full-colour blobs (built)

Markup is `<img l="A,B,C">` with ascending numbers split by `min()` / `clamp()` / `max()`. Fields are W*H colours at radix 4096 plus a base colour at 8 levels per channel, slotted into spare capacity. Render is one radial-gradient per cell (baseline's 10-stop alpha kernel, radius 1.5 cells, normal blending) over the base colour, via `@function --k(--c <color>, --p)`. The encoder solves all colours by least squares against the exact compositing weights. Files: bench/lab/carriers/blobgrid.mjs, pack.mjs, bench/methods/lab-carriers-blob{3x2,3x3,4x3}.mjs.

- Per-image bytes: 53.3 for 4x3 or 3x3; 36.2 for 3x2 (measured).
- Expected quality: Measured: 4x3 dE 8.62, ssim 0.368 (oracle 4x3 is 8.42); 3x3 dE 9.01. With 9-10 bit perceptual colours instead of 12-bit sRGB, 4x3 should fit about 45 B, or 5x4 about 60 B (untested).
- Risks: Recalc is about 0.65 ms per element with the typed colour argument (1.6 ms untyped). Limited to 3 numbers; beyond about 155 bits switch to the function-call form. Compositing is order-dependent, so colours must be fitted, not sampled.

#### function-call payload: l="--q(a,b,c,…)" as the general multi-value carrier

The attribute text is a custom-function call and the decoder is `[l]{background:attr(l type(*))}` plus `@function --q(...)`, which receives comma-split arguments (53-bit numbers, hex colours, angles, percentages, mixed) and returns the full background. Variants `--q`, `--r`, … can select different renderers per image with no extra bits. Mechanics verified in bench/lab/carriers/p07-pixels.cjs; bench/methods/lab-carriers-polar6.mjs is a working example with 7 hex colours.

- Per-image bytes: 9 fixed (`l="--q(` + `)"`) plus 16 digits + 1 comma per 53 bits; about 26 B for 53 bits, 43 B for 106, 77 B for 212.
- Expected quality: Carrier only; quality is whatever the renderer achieves with those bits. It removes the 3-number cap and the roughly 2 bits per number of ordering overhead.
- Risks: Parameter count is fixed per function (use defaults for optional ones). Every image's markup contains a function name, which couples HTML to the stylesheet version. Chromium only.

#### zero-decode stop list: l="<angle>,#rgb,…" (built)

The payload is literally the argument list of `linear-gradient()`. The whole decoder is `[l]{background:linear-gradient(attr(l type(*)))}` (48 B). Same encoder as lindec. A second attribute `m` with `#rgba` stops adds a crossed gradient layer. Files: bench/methods/lab-carriers-lin{2..6}.mjs, lab-carriers-cross33.mjs.

- Per-image bytes: 19.0 / 24.0 / 29.0 / 33.8 / 39.0 for 2-6 stops (measured).
- Expected quality: Measured: dE 11.40 / 10.19 / 9.82 / 9.54 / 9.36. Identical pixels to lindec at about 50% more raw bytes; the gap shrinks on the wire.
- Risks: Raw bytes are a third to a half higher than packed decimal. Still needs Chromium's typed `attr()`; a `style="--l:…"` plus `var(--l)` form should work more widely at +8 B, but that was only verified in Chromium (p11-stoplists.cjs).

#### attr20: drop-in for the shipped scheme (built)

Keep the shipped 20-bit payload and renderer, move the integer to `l="N"` without the -2^19 offset, read it with `attr(l type(*))`, and decode with `@function --b` (field) and `--r` (blob). File: bench/methods/lab-carriers-attr20.mjs.

- Per-image bytes: 10.0 measured (11 max), against 21.1.
- Expected quality: Identical to the baseline: dE 13.60, ssim 0.230, pixels within 1/255. Decoder is 864 B raw / 330 B brotli against 5581 / 511.
- Risks: Loses the baseline's cross-browser reach (Chrome 125+, Firefox 128+, Safari 18+) in exchange for bytes. A dual decoder (style-attribute fallback plus an `@supports` attr path) is possible but costs both.

#### hex-nibble carrier for colour-only payloads (not built end to end)

Each argument is `#rrggbbaa` (32 bits), passed as `l="#89abcdef"` or as arguments of a `--q()` call. The decoder slices nibbles inside `rgb(from var(--a) …)`, for example two 16-bit colours or eight 4-bit luma cells per token. Verified exact in bench/lab/carriers/p05-hex.cjs.

- Per-image bytes: 13 B for 32 bits; 4 + 5 + 10 per extra 32 bits in the function-call form (28 B for 64 bits, 48 B for 128).
- Expected quality: Same as decimal at equal bits. Raw density is 3.2 bits/byte against 3.1; under brotli it is about equal or slightly worse (11.7 B against 9.7 B at 53 bits).
- Risks: Bits can only become colours, never positions, sizes or angles. I see no advantage over mixed-radix decimal except decoder simplicity when fields align to nibbles.

### Files

- /home/user/lquip/bench/lab/carriers/lib.cjs - Playwright probe helper (withPage/close) used by every probe
- /home/user/lquip/bench/lab/carriers/p01-precision.cjs - bit-exactness sweep 20-64 bits for unregistered, <number> and <integer> carriers
- /home/user/lquip/bench/lab/carriers/p02-number-forms.cjs - sci notation, negatives, fractions, non-binary radices, and the 6-digit serialisation of registered numbers
- /home/user/lquip/bench/lab/carriers/p03-function.cjs - first @function probe (superseded by p03b, kept for the colour-returning function case)
- /home/user/lquip/bench/lab/carriers/p03b-function.cjs - @function typed vs untyped argument precision; var() list does not split into args
- /home/user/lquip/bench/lab/carriers/p04-attr.cjs - typed attr(): type(*), <number>, <integer>, <color>, arbitrary attribute names, width/height
- /home/user/lquip/bench/lab/carriers/p05-hex.cjs - hex colour channel exactness and nibble slicing over all 256 byte values
- /home/user/lquip/bench/lab/carriers/p06-lists.cjs - min/clamp/max list splitting, function call in markup, if(style()) lookups, float32 colour channels
- /home/user/lquip/bench/lab/carriers/p07-pixels.cjs - screenshot-level check of 53-bit extraction on <img> via both multi-number carriers
- /home/user/lquip/bench/lab/carriers/p08-sibling.cjs - <p> children indexing an inherited payload with sibling-index()
- /home/user/lquip/bench/lab/carriers/p09-mixedradix.cjs - 3000 random mixed-radix extractions near 2^53
- /home/user/lquip/bench/lab/carriers/p10-wire.mjs - gzip/brotli marginal bytes per image for each carrier at 20-318 bits
- /home/user/lquip/bench/lab/carriers/p11-stoplists.cjs - payload pasted into linear/conic gradients and per-layer position lists
- /home/user/lquip/bench/lab/carriers/p12-misc.cjs - selector tables, aspect ratio from width/height, fraction-of-height hack, container style query
- /home/user/lquip/bench/lab/carriers/p13-perf.mjs - recalc timing per bench method (reuses 48 payloads, so repeated-payload figures are misleadingly low)
- /home/user/lquip/bench/lab/carriers/p13b-perf-variants.mjs - recalc timing with 1000 unique payloads across five decoder styles plus baseline
- /home/user/lquip/bench/lab/carriers/p14-lut.cjs - paused-keyframes and if(style(--i = k)) lookup tables
- /home/user/lquip/bench/lab/carriers/pack.mjs - mixed-radix packer (optionally ascending for min/clamp/max) and field-extraction CSS emitter
- /home/user/lquip/bench/lab/carriers/fit.mjs - pixel loader and small least-squares solver for linear-in-colour render models
- /home/user/lquip/bench/lab/carriers/models.mjs - crossed-gradient and polar (conic ring + radial centre) fit models
- /home/user/lquip/bench/lab/carriers/lindec.mjs - factory for the one-number K-stop gradient methods
- /home/user/lquip/bench/lab/carriers/blobgrid.mjs - factory for WxH colour-blob grids carried as an ascending decimal list
- /home/user/lquip/bench/lab/carriers/pixdiff.mjs - max channel difference between two methods' renders
- /home/user/lquip/bench/methods/lab-carriers-attr20.mjs - baseline pixels with attr carrier and @function decoder (10.0 B)
- /home/user/lquip/bench/methods/lab-carriers-lindec2.mjs, lab-carriers-lindec3.mjs, lab-carriers-lindec4.mjs - one decimal number to fitted linear gradient (12.3 / 15.6 / 19.4 B)
- /home/user/lquip/bench/methods/lab-carriers-lin2.mjs … lab-carriers-lin6.mjs - zero-decode hex stop lists (lin4 also exports fitLinear, used by lindec)
- /home/user/lquip/bench/methods/lab-carriers-cross33.mjs - two crossed stop lists in attributes l and m
- /home/user/lquip/bench/methods/lab-carriers-polar6.mjs - function-call payload example: radial centre over conic ring
- /home/user/lquip/bench/methods/lab-carriers-blob3x2.mjs, lab-carriers-blob3x3.mjs, lab-carriers-blob4x3.mjs - blob grids on the 2-3 number sorted-list carrier

### Sources

- https://leanrada.com/notes/css-only-lqip/
- https://caniuse.com/mdn-css_types_attr_type_function_number
- https://developer.mozilla.org/en/css/attr
- https://bugzilla.mozilla.org/show_bug.cgi?id=1998245
- https://caniuse.com/mdn-css_at-rules_function
- https://developer.chrome.com/blog/delaying-shipping-of-css-functions.md.txt
- https://web-platform-dx.github.io/web-features-explorer/features/function
- https://bugzilla.mozilla.org/show_bug.cgi?id=1570236
- https://lists.w3.org/Archives/Public/public-css-archive/2019Dec/0007.html
- https://meyerweb.com/eric/thoughts/2025/08/07/infinite-pixels/
- https://simonwillison.net/2025/Apr/3/minimal-css-only-blurry-image-placeholders/
- https://dev.to/frzi/image-placeholders-in-pure-css-or-defying-gods-with-math-and-color-3a5d

## Prior art and follow-ups (`bench/lab/priorart/`)

I read Lean Rada's article, its HN thread (75 comments), his live-site CSS and every public follow-up I could find, ported the published variants into the harness, and measured them in Chromium 158 on the full 48-image corpus. Baseline today is dE 13.60 / ssim 0.230 at 21.1 B. The published follow-ups are few: frzi/lqip-css (32-bit #RRGGBBAA, three colours) scores dE 12.54 at 24 B; Gaubee/lqip-blurhash (32-bit hex plus mode, Rada cells plus 18-bit colour or a two-colour Oklab base plus a rotated grid) scores dE 9.70 at 34 B with my re-implemented encoder; Rada's own current site decoder (12 layers) scores worse than the article's, dE 15.61, with lquip's unchanged encoder. Three measured results matter most. (1) Keeping the shipped format and CSS byte for byte but encoding by analysis-by-synthesis takes dE from 13.60 to 10.66 at zero cost. (2) A luma/chroma oracle shows bits belong in lightness resolution: L at 6x4 with one chroma pair (7.91) beats full colour at 4x3 (8.42), so the community's push towards more colours is the wrong axis on this metric. (3) Plain two-stop radial blobs with normal blending reach the bicubic oracle once colours are solved against the composite (img2gradient's idea), with no eased stops or blend modes. Combining those with a verified carrier fact (Chromium decodes 53-bit integers exactly from an unregistered custom property or from attr(x type(*)), so the 20-bit limit is obsolete there) I built a prototype family, lumagrid: 4x3 in one integer gives dE 9.13 / ssim 0.340 at 26.5 B (18.5 B as a bare attribute), 6x4 gives 7.99 at 43 B, 8x6 gives 6.48 / 0.618 at 82 B, and 12x8 gives 6.31 / 0.684 at 101 B. Two limits on the reproductions: I did not execute Gaubee's published encoder (running downloaded code was blocked, so its protocol is driven by my own encoder), and the one-chroma lumagrid variants look visibly desaturated on multi-hue photos even though dE improves. Nothing was tested outside Chromium.

### Findings

#### Rada's original scheme and the rationale behind each choice

*Status: from-source-only*

20 bits = six 2-bit lightness cells (3x2) + Oklab base L2 a3 b3, offset by -2^19. The 20-bit budget comes from his observation that integers beyond +-999,999 lose precision ('1,234,567 becomes 1,234,560'). Rendering is six radial-gradient(50% 75% at cell centre) layers with 10 alpha stops (1, .98, .92, .82, .68, .32, .18, .08, .02, 0) emulating a two-parabola ease, blended hard-light over a flat base. Cell greys are 20/40/60/80%, so neutral 50% is not representable. Encoder: base = palette[0] of a 4-colour MMCQ (color-thief, every 10th pixel); cells = resize(3,2,fill) + sharpen(sigma 1), q = round(clamp(0.5 + L - Lbase) * 3). Alternatives he rejected: four 5-bit corner colours ('muddy, would need real bilinear interpolation / a shader'), a single solid colour, a genetic-algorithm encoder (no offline renderer), and attr() as carrier (not shipped then).

**Evidence.** Article text saved at /home/user/lquip/bench/lab/priorart/web/rada.txt; encoder at pinned commit 7b6739c saved as web/rada_lqip_7b6739c.mjs.

**Impact.** Sets the map: every limit he names (20 bits, no bilinear, no offline renderer, no attr()) is either obsolete or solvable in Chromium 158; see the findings below.

**Caveats.** lquip replaces the MMCQ dominant colour with a 4096-bin histogram, so 'baseline' is not byte-identical to Rada's encoder. tremby/lrlqip is the byte-faithful Rust port.

#### The 20-bit limit is obsolete in Chromium: 53 bits decode exactly from one integer

*Status: verified-in-chromium*

An unregistered custom property is substituted as raw tokens and calc()/mod()/round() run in double precision, so all 53 bits of an integer decode exactly. Precision is lost only when a number is computed and re-serialised: registered <number> and attr(x type(<number>)) hold 19 bits (6 significant digits, the same rounding Rada observed); registered <integer> and attr(x type(<integer>)) hold 31 bits. attr(x type(*)) is raw-token substitution and also keeps 53 bits, on <img>, quoted or unquoted. getComputedStyle prints large values as '5.47486e+07', which is a serialisation artefact only.

**Evidence.** node /home/user/lquip/bench/lab/priorart/probes/precision.mjs printed {"var":53,"reg-int":31,"reg-num":19,"attr-num":19,"attr-int":31}. probes/carriers.mjs decoded a 48-bit value into two exact 24-bit colours by pixel readback. probes/attr-carrier.mjs recovered four exact 14-bit chunks of a 53-bit attribute value.

**Impact.** One integer can carry 2.65x the bits of the shipped format: 48 bits cost 15 digits, so style="--a:120640876235398" is 27 B, or a="120640876235398" is 19 B, against 21 B for 20 bits today. Decimal digits carry 3.32 bits per char.

```css
[a]{--a:attr(a type(*)); --cell7:mod(round(down,var(--a)/8589934592),8)}   /* <img a="120640876235398"> */
```

**Caveats.** Chromium 158 only; Firefox and Safari not tested (typed attr() is Chromium-only as far as I know). Gaubee's article reports low-bit rounding for calc(var(--lqip) + pow(2,31)) in Chromium; I could not reproduce any loss up to 53 bits as long as no registered property sits in between.

#### Encoder alone: same 20-bit format, same decoder CSS, dE 13.60 to 10.66

*Status: verified-in-chromium*

Trying all 256 base colours and coordinate-descending the six cells against an offline model of the renderer gives dE 10.66 / ssim 0.285 / psnr 15.83 / dEBlur 8.93 at 21.3 B, against 13.60 / 0.230 / 14.43 / 12.07 for the shipped heuristic encoder. That is within 0.35 dE of the ideal for this architecture (L 3x2 + one chroma oracle: 10.31). The model rests on hard-light with a neutral grey source being affine in the backdrop, so the six layers collapse to out = M(x,y)*base + N(x,y).

**Evidence.** bun bench/run.mjs lab-priorart-abs-rada20 (method at /home/user/lquip/bench/methods/lab-priorart-abs-rada20.mjs, model in /home/user/lquip/bench/lab/priorart/lib.mjs: paperMasks, paperTransfer, fitCells). The gain appearing in the real Chromium render validates the model.

**Impact.** -2.94 dE and +0.055 ssim for zero bytes and zero decoder change. This is the 'future iteration' Rada sketches and what mattdesl proposed on HN; Gaubee's encoder does the same forward-render arbitration.

```css
hard-light, grey g, backdrop B (sRGB-encoded): g<=.5 -> 2gB ; g>.5 -> (2g-1) + 2(1-g)B ; per layer with alpha a: m = 1-a+a*mul, n' = m*n + a*off, M *= m
```

**Caveats.** The search minimises the harness's own headline metric (mean Oklab dE at ~24 px), so part of the gain is metric alignment. Encode time is about 1 s per image in plain JS; a smarter search would be much faster.

#### Where bits should go: lightness resolution, not chroma

*Status: verified-by-computation*

Unquantised oracle with Oklab L and a/b at different grid sizes (bicubic), dE / ssim: L3x2+ab1x1 10.31/0.251; L3x2+ab3x2 9.98/0.252; L4x3+ab1x1 8.96/0.358; L4x3+ab4x3 8.43/0.358; L6x4+ab1x1 7.91/0.478; L6x4+ab2x2 7.59; L6x4+ab6x4 7.15/0.476; L8x6+ab1x1 6.83/0.622; L8x6+ab2x2 6.49; L8x6+ab8x6 5.83/0.618; L12x8+ab3x2 5.39/0.755; L16x11+ab4x3 4.35/0.851. One global chroma pair costs only 0.3 to 1.0 dE at any luma size, and ssim depends on luma alone.

**Evidence.** bun /home/user/lquip/bench/lab/priorart/probes/oracle-lumachroma.mjs (uses the harness score() on all 48 images; 21 configurations).

**Impact.** Rada's 'one hue + luma cells' split is the right architecture. frzi (three colours) and Gaubee Dual-A9 (two colours) spend bits on the wrong axis: L6x4 with one colour (7.91) beats full colour at 4x3 (8.43). A 2x2 chroma grid recovers about a third of the remaining chroma loss for 32 bits.

**Caveats.** The metric is a mean Oklab distance; images with several saturated hues look visibly desaturated with one chroma pair (visible in /home/user/lquip/bench/lab/priorart/sheet-priorart.png) even though dE improves.

#### Plain two-stop radial blobs reach the bicubic oracle if colours are solved against the composite

*Status: verified-in-chromium*

One radial-gradient(1.7/cols 1.7/rows at cell centre, C, C-transparent) per cell, normal alpha-over, with colours from a linear least-squares solve of the composite (img2gradient's 'compensation solver'), scores 3x2: 9.94 (oracle 9.97), 4x3: 8.66 (8.42), 6x4: 7.29 (7.15), 8x6: 5.89 (5.82). With naive per-cell average colours 3x2 scores 11.97. The composite is linear in the blob colours (w_k = a_k * product of (1 - a_j) over layers above), so the solve is convex.

**Evidence.** bun bench/run.mjs lab-priorart-img2grad-{3x2n,3x2,4x3,6x4,8x6}; solver in /home/user/lquip/bench/lab/priorart/blobgrid.mjs (written from img2gradient's README description, not its code).

**Impact.** Rada's 10-stop eased falloff and hard-light blending are not needed for smoothness; the encoder can absorb the kernel shape. A 2-stop gradient with no blend modes also makes the decoder much smaller and cheaper to paint. As published (inline CSS) the family costs about 60 B per blob (366 B to 2.9 kB per image); with a shared decoder the same picture costs only the bits.

```css
radial-gradient(42.5% 56.7% at 12.5% 16.7%,#c4b6a4,#c4b6a400)  /* 4x3 grid, overlap 1.7 */
```

**Caveats.** Overlap 1.7 is img2gradient's default and was not tuned. Solved colours can clip at 0 or 1.

#### Prototype 'lumagrid': measured bytes/quality frontier that beats every published variant

*Status: verified-in-chromium*

L cells (2 or 3 bit) plus 1 or 2x2 chroma corners (4+4 bit, power-1.5 companded) plus 1 rotation bit plus base L, packed into plain integers, rendered as two-stop radial blobs with oklab() colours, encoded by least squares then quantised coordinate descent. Measured dE / ssim / psnr at B per image, decoder brotli: 4x3x3b, 48 bits, 1 integer: 9.13 / 0.340 / 16.88 at 26.5 B, 470 B. Same as a bare attribute: 18.5 B. 5x4x2b, 51 bits: 8.93 / 0.406 / 17.02 at 27.4 B. 6x4x3b + 1 chroma, 84 bits: 7.99 / 0.457 / 17.67 at 42.8 B. 6x4x3b + 2x2 chroma, 108 bits: 7.66 / 0.457 at 54.7 B. 8x6x2b, 107 bits: 7.55 / 0.574 at 54.3 B. 8x6x3b + 2x2, 180 bits: 6.48 / 0.618 / 18.93 at 82 B (equals the L8x6+ab2x2 oracle, 6.49). 12x8x2b + 2x2, 227 bits: 6.31 / 0.684 / 19.32 at 100.7 B.

**Evidence.** bun bench/run.mjs lab-priorart-lumagrid-{4x3-48b,4x3-attr,5x4-51b,6x4-84b,6x4-108b,8x6-107b,8x6-180b,12x8-227b}; generator and encoder in /home/user/lquip/bench/lab/priorart/lumagrid.mjs; contact sheet /home/user/lquip/bench/lab/priorart/sheet-priorart.png.

**Impact.** Against the baseline (13.60 at 21.1 B): 4x3-attr is both smaller (18.5 B) and 4.5 dE better; 8x6-180b halves dE at 4x the bytes. Against Gaubee's 9.70 at 34 B: 9.13 at 26.5 B. Bit for bit it also beats a true BlurHash decode: BlurHash 4x3 (28 chars, about 178 bits) scores 9.64, lumagrid 8x6 at 180 bits scores 6.48.

```css
[style*="--a:"]{--q:mod(var(--a),2);--Am:calc(sign(mod(round(down,var(--a)/16),16) - 8)*pow(abs(mod(round(down,var(--a)/16),16) - 8)/8,1.5)*0.32);--rx:calc(42.5% + var(--q)*14.1667%);--c0:oklab(calc(0.06 + mod(round(down,var(--a)/4096),8)*0.1314) var(--Am) var(--Bm)); ... background:radial-gradient(var(--rx) var(--ry) at calc(12.5% + var(--q)*4.1667%) calc(16.6667% + var(--q)*-4.1667%),var(--c0),transparent), ... ,oklab(<base L> var(--Am) var(--Bm))}
```

**Caveats.** One-chroma variants look grey on multi-hue photos. Decoder CSS grows with cells and with 2x2 chroma (8x6-180b: 42 kB raw / 2.5 kB brotli; 12x8: 84 kB / 4.4 kB) because bilinear chroma is expanded per cell. 48 to 96 gradient layers per image; paint cost not measured. Encoder optimises the harness metric. It sets the background shorthand including background-color.

#### frzi/lqip-css (three colours in #RRGGBBAA) reproduced: better colour, worse structure

*Status: verified-in-chromium*

Verbatim decoder and published encoder (resize to 3x3, take top-left, centre and bottom-right pixels, pack RGB 4-4-3 / 4-4-3 / 3-4-3): dE 12.54 / ssim 0.196 / psnr 15.19 / dEBlur 10.85 at 24.0 B, decoder 2219 B raw / 472 B brotli. Bits are read with relative colour syntax, e.g. calc(mod(round(down, r * 255), pow(2,4)) / 15); rendering is two eased radial blobs (150% 75% at 80% 100% and 100% 75% at 40% 50%) over a flat colour.

**Evidence.** bun bench/run.mjs lab-priorart-frzi3; CSS copied to /home/user/lquip/bench/lab/priorart/css/frzi-lqip.css from the repo (web/frzi_lqip.css); article text at web/frzi.txt.

**Impact.** -1.06 dE against the baseline for +3 B, but ssim drops by 0.034 and it loses to the same-bytes abs-rada20 (10.66). Its lasting contribution is the carrier: a hex colour gives 32 exact bits in 9 characters, and relative colour syntax destructures it into four 8-bit fields.

**Caveats.** The Elixir port (Image.Lqip.Css) improves only the quantiser (nearest packed colour by CIEDE2000, to stop near-greys tinting); not reproduced. frzi suggests a second variable for six colours; not built anywhere I found.

#### Gaubee/lqip-blurhash (32-bit hex + 4 modes) reproduced with a re-implemented encoder

*Status: verified-in-chromium*

Protocol: R = ca cb cc cd, G = ce cf mode(2) hi(2), B and A = colour field; modes 0/1 = one L6 a6 b6 Oklab base; modes 2/3 = two L3 a3 b3 endpoints as linear-gradient(in oklab); odd modes = cell grid rotated 90 degrees (2 columns x 3 rows). Rada's six hard-light cells are frozen. Measured with the verbatim CSS and my encoder: mode 0 only 10.22 / 0.284; mode 2 only 10.34 / 0.269; best of four 9.70 / 0.320 / 16.43, all at 34.0 B, decoder 15188 B raw / 1932 B brotli. Their own claim: Dual-A9 beats single on 33 of 34 private images (mean Oklab RMSE 0.084 against 0.103); Chrome-versus-model pixel RMSE 0.005.

**Evidence.** bun bench/run.mjs lab-priorart-gaubee-{single,dual,auto}; CSS at /home/user/lquip/bench/lab/priorart/web/gaubee_lqip.css (only the selector changed); encoder /home/user/lquip/bench/lab/priorart/gaubee.mjs; their article at web/gaubee_article.txt.

**Impact.** Twelve extra colour bits buy only 0.44 dE over the 20-bit format once both use a good encoder (10.22 against 10.66). The rotated grid is the useful part: 12 of the 48 corpus images are portrait, and 'auto' gains about 0.5 dE and 0.036 ssim mostly from it.

```css
--paper-single-code: calc(mod(g, 4) * 65536 + b * 256 + alpha * 255);  /* r g b alpha only resolve where the var() lands inside rgb(from var(--lqip) ...) */
```

**Caveats.** I did not run their published TypeScript encoder (executing downloaded code was blocked in this session); it is kept as reference text in web/gaubee_ts_reference/. Their objective (midtone-chroma squared error against Gaussian-blurred targets) differs from mine, so their real encoder may score differently. Their decoder converts Oklab to sRGB by hand in calc(), which accounts for most of its 15 kB.

#### Rada's live-site decoder has changed since the article, and scores worse with the unchanged encoder

*Status: verified-in-chromium*

leanrada.com/common.css today uses 12 layers (six half-alpha blobs blended hard-light on top of six full-alpha blobs blended overlay), cell greys of 0/33/67/100% instead of 20 to 80%, and the selector [style*="--lqip:"]:where([loading=lazy],[preload=none],.force-lqip). With lquip's encoder: dE 15.61 / ssim 0.234 / psnr 13.38 at 21.1 B, decoder 10730 B raw / 706 B brotli.

**Evidence.** bun bench/run.mjs lab-priorart-rada-site2026; block extracted verbatim to /home/user/lquip/bench/lab/priorart/css/rada-site-2026.css from web/rada_common.css (fetched 2026-11-30).

**Impact.** Not a direction worth following: 2 dE worse, with double the layers. It mainly raises contrast.

**Caveats.** The encoder was not re-tuned for the stronger contrast and I could not find his current encoder (the script path returns 404 on the default branch), so this is a lower bound for his deployed pipeline.

#### BlurHash-to-CSS as published (unpic-placeholder) is worse than the 21-byte baseline

*Status: verified-in-chromium*

@unpic/placeholder blurhashToCssGradients (BlurHash 4x3 decoded to a 4x3 grid, twelve radial-gradient(at X% Y%, #hex, #00000000 50%) layers sorted brightest first, no base colour) scores dE 14.86 / ssim 0.206 / psnr 13.53 at 617 B per image. MoritzGruber/blurhash-to-css-gradient is the same code path.

**Evidence.** bun bench/run.mjs lab-priorart-unpic-blurhash; algorithm read from the repo's src/format.ts (saved as web/unpic_format.ts) and re-implemented with my own BlurHash encoder/decoder in lib.mjs.

**Impact.** Naive overlapping blobs double-blur and let the page background show through; the compensated version of the same primitive at 4x3 scores 8.66. Nothing to adopt except as a negative control.

**Caveats.** My BlurHash implementation was written from memory of the reference algorithm and not checked against the reference library byte for byte.

#### Calibration: true BlurHash decode and data-URL WebP on this harness

*Status: verified-by-computation*

True BlurHash decode (not CSS): 4x3 components (28 chars) 9.64 / 0.330; 6x4 (52 chars) 8.71 / 0.424; 9x6 (112 chars) 7.76 / 0.557. Inline WebP data URL (not CSS-only): 8 px q50: 7.37 / 0.511 at 161 B; 16 px q40: 5.07 / 0.767 at 197 B; 24 px q30: 4.22 / 0.857 at 253 B (max 437 B).

**Evidence.** bun bench/run.mjs lab-priorart-oracle-blurhash-{4x3,6x4,9x6} and lab-priorart-ref-datauri-webp-{8,16,24} (the WebP ones are rendered in Chromium as a background).

**Impact.** A CSS-only grid already beats BlurHash per bit, and beats the data-URL family below about 100 B (lumagrid 8x6: 6.48 at 82 B against WebP-8: 7.37 at 161 B). Above about 200 B the data URL wins clearly (5.07 at 197 B), so the CSS-only niche is roughly 15 to 120 B per image.

**Caveats.** The HN claim '24x16 WebP in 144 bytes' is the raw file size; base64 plus the style wrapper brings it to about 250 B. ThumbHash and Handsum (nigeltao, 2026-07, 48 to 147 bytes, DCT, WASM decoder) were not measured.

#### Aspect ratio is available to the decoder for free via typed attr()

*Status: verified-in-chromium*

On <img width=400 height=600>, --w:attr(width type(<number>),3); --h:attr(height type(<number>),2); --rot:clamp(0,sign(var(--h) - var(--w)),1) yields 1 for portrait and 0 for landscape; if(style(--h > --w): 1; else: 0) gives the same result.

**Evidence.** node /home/user/lquip/bench/lab/priorart/probes/attr-carrier.mjs printed rot 1 for 400x600, 0 for 600x400, 0 with no attributes.

**Impact.** The rotation bit that Gaubee spends two payload bits and a second custom property on can be derived at no cost, letting any grid transpose for portrait images. The shipped decoder uses 3x2 for every aspect.

```css
img{--w:attr(width type(<number>),3);--h:attr(height type(<number>),2);--rot:clamp(0,sign(var(--h) - var(--w)),1)}
```

**Caveats.** Not wired into a harness method (lumagrid still spends 1 bit). Uses intrinsic dimensions, which can differ from the displayed box under object-fit or art direction. Chromium-only.

#### Token-level carriers: what does and does not destructure

*Status: verified-in-chromium*

A comma-separated colour list in a custom property or in attr(l type(*)) can be dropped straight into a gradient (linear-gradient(90deg, attr(l type(*))) painted #f00 | #0f0 from l="#f00 50%,#0f0 50%" on an <img>). A CSS @function does not split a substituted comma list into its parameters (--pick2(var(--l)) painted nothing). attr(c type(<color>)) with #12345678 computed to rgba(18, 52, 86, 0.47).

**Evidence.** node /home/user/lquip/bench/lab/priorart/probes/carriers.mjs (pixel readback from a screenshot).

**Impact.** Lists can feed n-ary constructs such as gradient stops, but individual list items cannot be addressed, so packed numbers or hex colours remain the way to carry independently-used fields. Relative colour syntax is the one destructuring primitive: four fields per colour.

**Caveats.** I did not test carrying three space-separated numbers into color(srgb ...) and reading them back with relative colour syntax; that might give about 3 x 24 bits per property.

#### Hacker News thread (470 points, 75 comments): distinct ideas and their status

*Status: from-source-only*

matthberg: drop the base L bits because cells already carry L, modulate the base colour's L in Oklab instead of grey overlays, movable blob centres chosen from preset layouts. tempoponet: trade luminance for a second hue, pick a better dominant colour (grey averages). mattdesl: dominant colour in Oklab rather than RGB median cut, genetic optimisation with a simulated renderer. esprehn (Chromium engineer): [style*="--lqip:"] forces every inline style to be serialised on each style recalc, so match a boolean attribute or class instead. cAtte_/cendyne: attr() carrier. WorldMaker: put the base colour in the high bits. bmandale: a four-colour demo (link dead). bufferoverflow: tiny WebP instead. ssttoo: two-colour linear-gradient ('GIP', about 60 B inline). Several: page was sluggish on phones, broken on Safari below 18.

**Evidence.** Full thread via the Algolia API, saved at /home/user/lquip/bench/lab/priorart/web/hn.txt.

**Impact.** Mostly confirmed or overtaken by measurement here: the simulated-render encoder is the largest free win (-2.94 dE); 'more hue' is the wrong axis; the attr() carrier saves 8 B per image; the selector advice is free to adopt. Preset layouts and per-cell Oklab modulation remain unbuilt in their original form (lumagrid's oklab(L_k a b) blobs are effectively the latter).

**Caveats.** No Lobsters or Reddit thread for the article turned up in search; Lobsters' only recent LQIP story is Handsum.

#### Other ports and adjacent tools found (no new rendering ideas)

*Status: from-source-only*

tremby/lrlqip (Rust encoder, byte-faithful to Rada, ships the decoder as CSS/Sass/Tailwind 4 plugin, refuses transparent images); enohuang3108/css-only-lqip-generator and AlphaT7/pure-css-LQIP (copies); bonniss26/lqip (PHP, css_only mode marked experimental: 'on evenly lit photos about half the time the layout vanishes and only one colour is left', 'near-grey images can come out tinted'); an 11ty integration (CloudCannon forum; notes sharp's dominant colour gave worse gradients than color-thief); Drupal core issue 3523781 (considers the technique, worried a 3x2 placeholder will not count for LCP); astro-lqip (a 'css' gradient mode among base64/colour/SVG); MarcinDudekDev/img2gradient (2026, grid/adaptive/refined blobs, claims CIEDE2000 3.28 to 1.32 at 13x13 with per-blob position and ellipse refinement for about 1.6 kB brotli); cssgip/Gradify (two- to four-stop inline linear gradients); ckgiri/blurly (BlurHash/ThumbHash to CSS).

**Evidence.** READMEs and pages saved under /home/user/lquip/bench/lab/priorart/web/ (readme_*.md, bonniss.txt, cloudcannon.txt, drupal.txt, perfplanet.txt, elixir_lqip.md).

**Impact.** The public design space is narrow: two real protocol extensions (frzi, Gaubee) and one rendering/solver advance (img2gradient). Practitioner complaints (layout vanishing, tinted greys, no transparency) all trace to 2-bit cells with no neutral level and an 8-bit colour, which the encoder fix and a few more bits address.

**Caveats.** The GitHub API was only partly reachable through the session proxy (search worked, tree listing did not), so smaller forks may be missed. img2gradient's adaptive and refined modes were not reproduced.

### Candidate methods proposed

#### A. Ship the analysis-by-synthesis encoder for the existing 20-bit format

No format or CSS change. Encoder: build the six blob alpha masks at about 24 px, collapse the hard-light stack to out = M*base + N, loop over all 256 base codes, coordinate-descend the six 2-bit cells on mean Oklab error, keep the best. Reference implementation: /home/user/lquip/bench/methods/lab-priorart-abs-rada20.mjs with paperMasks / paperTransfer / fitCells in /home/user/lquip/bench/lab/priorart/lib.mjs.

- Per-image bytes: 21.3 B (unchanged)
- Expected quality: Measured: dE 10.66 / ssim 0.285 / psnr 15.83 against 13.60 / 0.230 / 14.43. The ideal for this architecture is 10.31, so little is left without changing the format.
- Risks: About 1 s per image in naive JS (exhaustive base x descent); needs pruning or a closed-form base estimate for production. Tuned to the harness metric; check it does not look worse on flat or graphic images. Because cells cannot express neutral, some images may get a different 'look' from today's output.

#### B. lumagrid-1: 4x3 lightness cells + one chroma pair in a single 48-bit integer

Carrier: one integer, style="--a:N" or the bare attribute a="N" read with --a:attr(a type(*)). Bits from LSB: rot(1), base L(3), chroma a(4), chroma b(4), 12 cells x 3 bit. Decode: mod(round(down,var(--a)/2^k),2^n); L = 0.06 + q*0.1314; chroma = sign(q-8)*pow(abs(q-8)/8,1.5)*0.32. Render: 12 x radial-gradient(42.5% 56.67% at centre, oklab(L_k a b), transparent) over an oklab base colour, normal blending; rot swaps to 3x4 by calc(x0 + rot*(x1-x0)). Encoder: least-squares blob colours, then quantise, then coordinate descent on dE. Generator: /home/user/lquip/bench/lab/priorart/lumagrid.mjs with {cols:4, rows:3, lumaBits:3, chroma:1}.

- Per-image bytes: 26.5 B as style, 18.5 B as attribute (measured)
- Expected quality: Measured: dE 9.13 / ssim 0.340 / psnr 16.88, decoder 3.0 kB raw / 470 B brotli. Oracle for L4x3 + one chroma is 8.96. The 5x4 x 2-bit variant (51 bits, 27.4 B) measures 8.93 / 0.406.
- Risks: Chromium-only as built: 53-bit arithmetic through var() is untested in Firefox and Safari, and typed attr() is Chromium-only. One chroma pair desaturates multi-hue photos. The rot bit could be dropped by reading width/height with attr(), which frees a bit but ties the layout to intrinsic size.

#### C. lumagrid-2: 6x4 or 8x6 lightness cells + 2x2 bilinear chroma in 2 to 4 integers

Same generator, more words: 6x4 x 3 bit + one chroma = 84 bits in two 42-bit integers; 8x6 x 2 bit + one chroma = 107 bits in three; 8x6 x 3 bit + 2x2 chroma = 180 bits in four 46-bit integers (--a to --d). Chroma corners are 4+4 bit each; each cell's a/b is a bilinear blend in calc() at the cell centre.

- Per-image bytes: 42.8 B (6x4-84b), 54.3 B (8x6-107b), 82.0 B (8x6-180b), 100.7 B (12x8 x 2 bit, 227 bits); about 8 B less per word as bare attributes
- Expected quality: Measured: 7.99 / 0.457; 7.55 / 0.574; 6.48 / 0.618 (equal to the L8x6+ab2x2 oracle); 6.31 / 0.684. For comparison, a WebP data URL at 8 px scores 7.37 / 0.511 at 161 B.
- Risks: Decoder size: 2x2 chroma expands per cell (42 kB raw / 2.5 kB brotli at 8x6, 84 kB / 4.4 kB at 12x8); it should be restructured, for example chroma as its own low-resolution blob layer under luma-only layers, which would also test whether a blend mode can apply chroma separately. 48 to 96 gradient layers per image: paint and scroll cost is unmeasured, and HN readers already called the 6-layer original sluggish on phones. Returns diminish past 8x6 at 2 to 3 bits per cell.

#### D. Aspect-aware grid for free via attr(width) / attr(height)

Add to any decoder: --w:attr(width type(<number>),3); --h:attr(height type(<number>),2); --rot:clamp(0,sign(var(--h) - var(--w)),1); and express blob centres and radii as calc(landscape + var(--rot)*(portrait - landscape)). For the Rada layout the portrait values are Gaubee's: radii 75% 50%, centres x 25%/75%, y 83.33%/50%/16.67%. The encoder picks the transposed grid when height > width.

- Per-image bytes: 0 extra
- Expected quality: Not measured in isolation. The rotated grid is the main reason Gaubee 'auto' beats 'single' (9.70 against 10.22 dE, 0.320 against 0.284 ssim) on a corpus with 12 of 48 portrait images; expect roughly a quarter to half a dE on the corpus mean and much more on portrait images.
- Risks: Chromium-only. Wrong when the displayed aspect differs from the intrinsic one. Images without width/height attributes fall back to landscape, so the encoder must know whether the attributes will be present.

#### E. Transform-coded payload: inverse DCT in calc(), rendered with the blob grid

Carry quantised low-frequency DCT coefficients (ThumbHash-style: luma triangle of about 5x5 to 7x7, chroma 2x2 or 3x3) in two to four integers. The decoder evaluates each cell's L as a fixed linear combination of coefficients in calc() (constants are the cosine basis at cell centres) and feeds the result to the lumagrid blob renderer. The encoder optimises coefficients through the full forward model.

- Per-image bytes: About 45 to 85 B for 100 to 190 bits
- Expected quality: Unmeasured. The aim is to drive a 12x8 or 16x11 luma grid (oracles 5.4 and 4.35 with low-resolution chroma) from fewer bits than 2 to 3 per cell. A plain BlurHash at 178 bits only reaches 9.64 because it spends bits on chroma, so the gain depends on luma-heavy allocation.
- Risks: Decoder CSS grows as cells x coefficients (96 cells x 28 terms); may not beat direct 2-bit cells at these sizes, since A-b-S already dithers quantisation across overlapping blobs. Ringing on hard edges. Highest effort of the five.

### Files

- /home/user/lquip/bench/lab/priorart/lib.mjs - colour maths, analysis targets, affine forward model of the Rada hard-light renderer (paperMasks, paperTransfer, fitCells), minimal BlurHash encode/decode
- /home/user/lquip/bench/lab/priorart/lumagrid.mjs - generator for the lumagrid prototype family: field layout, decoder CSS, least-squares + quantised descent encoder, style or attr carrier
- /home/user/lquip/bench/lab/priorart/blobgrid.mjs - img2gradient-style inline blob grid with the compensation solver
- /home/user/lquip/bench/lab/priorart/gaubee.mjs - clean-room encoder for the Gaubee #RRGGBBAA + mode protocol (single, dual, rotated)
- /home/user/lquip/bench/lab/priorart/gaubee-method.mjs - harness glue for the three Gaubee methods (loads their CSS, swaps the selector)
- /home/user/lquip/bench/lab/priorart/probes/precision.mjs - bits that survive each numeric carrier (var 53, registered integer 31, registered number 19, attr number 19, attr integer 31)
- /home/user/lquip/bench/lab/priorart/probes/carriers.mjs - pixel-level check of 48-bit decode, attr(type(*)) lists in gradients, @function non-destructuring, typed colour and integer attrs
- /home/user/lquip/bench/lab/priorart/probes/attr-carrier.mjs - 53-bit integer through a bare attribute, and rotation bit from img width/height
- /home/user/lquip/bench/lab/priorart/probes/oracle-lumachroma.mjs - luma-versus-chroma resolution oracle table (21 configurations, harness metrics)
- /home/user/lquip/bench/lab/priorart/css/rada-site-2026.css - Rada's current 12-layer site decoder, extracted verbatim
- /home/user/lquip/bench/lab/priorart/css/frzi-lqip.css - frzi/lqip-css decoder, verbatim
- /home/user/lquip/bench/lab/priorart/sheet-priorart.png - contact sheet: source, baseline, abs-rada20, frzi3, gaubee-auto, lumagrid 4x3 / 6x4-84b / 8x6-180b on six images
- /home/user/lquip/bench/lab/priorart/web/ - fetched sources as reference text only (Rada article, encoder and common.css, HN thread, frzi article, Gaubee CSS/article/TypeScript, unpic and img2gradient sources, READMEs); nothing in it is executed
- /home/user/lquip/bench/methods/lab-priorart-abs-rada20.mjs - shipped format and CSS with the analysis-by-synthesis encoder
- /home/user/lquip/bench/methods/lab-priorart-rada-site2026.mjs - Rada live-site decoder
- /home/user/lquip/bench/methods/lab-priorart-frzi3.mjs - frzi three-colour hex variant
- /home/user/lquip/bench/methods/lab-priorart-gaubee-single.mjs, lab-priorart-gaubee-dual.mjs, lab-priorart-gaubee-auto.mjs - Gaubee protocol, three mode selections
- /home/user/lquip/bench/methods/lab-priorart-unpic-blurhash.mjs - unpic-placeholder BlurHash to inline radial gradients
- /home/user/lquip/bench/methods/lab-priorart-img2grad-3x2n.mjs, -3x2.mjs, -4x3.mjs, -6x4.mjs, -8x6.mjs - inline blob grids, naive and compensated
- /home/user/lquip/bench/methods/lab-priorart-lumagrid-4x3-48b.mjs, -4x3-attr.mjs, -5x4-51b.mjs, -6x4-84b.mjs, -6x4-108b.mjs, -8x6-107b.mjs, -8x6-180b.mjs, -12x8-227b.mjs - lumagrid prototypes
- /home/user/lquip/bench/methods/lab-priorart-oracle-blurhash-4x3.mjs, -6x4.mjs, -9x6.mjs - true BlurHash decode calibration (not CSS)
- /home/user/lquip/bench/methods/lab-priorart-ref-datauri-webp-8.mjs, -16.mjs, -24.mjs - data-URL WebP reference points (not CSS-only)

### Sources

- https://leanrada.com/notes/css-only-lqip/
- https://leanrada.com/notes/css-only-lqip/gallery/
- https://leanrada.com/common.css
- https://github.com/Kalabasa/leanrada.com/blob/7b6739c7c30c66c771fcbc9e1dc8942e628c5024/main/scripts/update/lqip.mjs
- https://news.ycombinator.com/item?id=43523220
- https://simonwillison.net/2025/Apr/3/minimal-css-only-blurry-image-placeholders/
- https://hackaday.com/2025/05/01/blurry-image-placeholders-generated-with-minimal-css
- https://frontendmasters.com/blog/minimal-css-only-blurry-image-placeholders/
- https://dev.to/frzi/image-placeholders-in-pure-css-or-defying-gods-with-math-and-color-3a5d
- https://github.com/frzi/lqip-css
- https://image.hexdocs.pm/lqip_css.html
- https://github.com/Gaubee/lqip-blurhash
- https://gaubee.com/pages/article/articles/0063.css-only-lqip-paper-dual-a9
- https://github.com/tremby/lrlqip
- https://github.com/enohuang3108/css-only-lqip-generator
- https://github.com/AlphaT7/pure-css-LQIP
- https://github.com/MarcinDudekDev/img2gradient
- https://github.com/ascorbic/unpic-placeholder
- https://github.com/MoritzGruber/blurhash-to-css-gradient
- https://github.com/ckgiri/blurly
- https://github.com/felixicaza/astro-lqip
- https://packagist.org/packages/bonniss26/lqip
- https://community.cloudcannon.com/t/css-based-low-quality-image-place-holders/225
- https://www.drupal.org/node/3523781
- https://calendar.perfplanet.com/?p=2322
- https://nigeltao.github.io/blog/2026/handsum.html
- https://lobste.rs/search?q=lqip&what=stories&order=newest

## Rendering primitives (`bench/lab/render/`)

I measured ten render primitives in real Chromium 158 by feeding each the same W×H grid as raw hex colours (48-photo corpus, 4x3 / 6x4 / 8x6). The main result: once cell colours are least-squares solved against the primitive's own forward model, every smooth primitive lands on or slightly above the bicubic oracle (4x3: 8.18-8.40 vs 8.42; 6x4: 6.92-7.04 vs 7.15; 8x6: 5.64-5.80 vs 5.82), so dE no longer separates them. What separates them is visual smoothness, decoder size, paint cost, element requirements and tolerance to coarse quantisation. No route gives 'draw hard cells, get free interpolation' from gradients alone (image-set resolution, background-size, zoom, border-image slices, cross-fade and image-rendering all keep hard stops hard), but two blur routes do. (1) On a bare img: hard cells painted at 80% alpha plus one constant alpha-keyed SVG filter (data: URL) that blurs sub-opaque pixels and passes fully opaque pixels through; the loaded image came back bit-identical (0 differing samples). (2) With a wrapper: hard cells on the wrapper and backdrop-filter on the child, which was the smoothest of everything measured. Without any filter on a bare img, two new exact-arithmetic primitives work: additive Gaussian splats and signed cosine (DCT) synthesis, both built on background-blend-mode: difference (|B-S| is an exact subtract; one white difference layer inverts). Exact bilinear needs only one masked pseudo-element for any grid size (odd rows opaque, even rows under a tent mask), but shows creases. Three Chromium behaviours matter for decoder design: gradients are ordered-dithered (the error accumulates linearly through difference chains unless phases alternate), any non-legacy stop colour (color-mix(), color(), oklab()) silently switches gradient interpolation to Oklab unless 'in srgb' is written, and stacks of very-low-alpha layers lose precision (50 layers of 1% white gave 82 instead of 100.7). Cross-browser status of everything here is from memory, not tested; in particular Safari support for filter:url(data:...) is uncertain.

### Findings

#### Ranked render primitives (raw hex colours in, solved vs plain sampled)

*Status: verified-in-chromium*

Mean dE over 48 images, LS-solved colours (plain sampled colours in brackets), against the oracle ceilings 4x3 = 8.42, 6x4 = 7.15, 8x6 = 5.82.
- Exact bilinear, div + ::before mask: 8.19 / 6.96 / 5.64 (8.70 / 7.43 / 6.11).
- Sub-band stepped bilinear, bare img, K=4: 8.19 / 6.95 / 5.65.
- Additive Gaussian splats via difference, bare img, no filter: 8.20 / 6.99 / 5.68 (9.04 / 7.76 / 6.44).
- Hard cells + alpha-keyed SVG blur, bare img, sigma .5 cell: 8.27 / 7.04 / 5.74 (9.29 / 7.95 / 6.62); sigma .35 at 6x4: 6.94 (7.51).
- Hard cells + backdrop-filter blur, wrapper + child: 8.28 / 7.04 / 5.80 (9.30 / 7.90 / 6.72).
- Alpha-over blobs, 9-stop Gaussian profile R=1.7: 8.36 / 7.00 / 5.70.
- Alpha-over blobs, shipped 10-stop falloff R=1.5: 8.40 / 6.96 / 5.67.
- Alpha-over 2-stop cone blobs R=1.7: 8.66 / 7.29 / 5.89 (10.67 / 9.37 / 8.08).
- Hard cells only (nearest neighbour): (8.88 / 7.68 / 6.36).
- Cosine synthesis via difference, bare img: 4x3 set 8.18, 6x4 set 6.92, triangular 6x4 (16 coefficients) 7.51, triangular 8x6 (30 coefficients) 6.37.
Render efficiency (oracle dE / method dE) is 0.97-1.03 for every solved primitive and 0.72-0.97 unsolved.

**Evidence.** bun bench/lab/render/runall.mjs --re 'lab-render-' (methods bench/methods/lab-render-*.mjs, generated by bench/lab/render/gen.mjs); results in bench/out/lab-render-*/results.json and bun bench/compare.mjs. Forward models checked against Chromium by bench/lab/render/validate.mjs (mean abs error 0.3-1.8 of 255).

**Impact.** Rendering fidelity in dE is saturated once the encoder solves colours against the exact model, so spend effort on encoding. Choose the primitive by smoothness, decoder bytes, paint cost and element constraints.

**Caveats.** The oracle is a bicubic upscale of plain samples, not an LS optimum, which is why solved primitives can beat it. dE at 32px barely penalises blockiness: hard cells alone score 7.68 at 6x4. Solving was done in sRGB MSE, not Oklab.

#### Visual smoothness, paint cost and decoder size at 6x4

*Status: verified-in-chromium*

Crease index (99th percentile |Laplacian| of luma at 128px, lower is smoother): oracle 2.10; backdrop blur 2.20; SVG-key blur 2.68; solved alpha-over blobs 2.9-3.0 (visible halo/splotch overshoot on inspection); eased bilinear 3.2-3.5; cosine synthesis 3.39 and additive splats 3.60 (smooth, the number is dither grain); bilinear 3.63 (visible crease lines at cell centres); sub-bands K=4 14.6, K=2 21.1; hard cells 36.3.
Paint cost per 240x160 placeholder over a flat colour (headless software raster): hard cells 0.15 ms; bilinear mask 0.49; cone blobs 0.75; shipped baseline 0.96; sub-bands K=4 1.10; backdrop 1.12; SVG-key 1.52; cosine 4x3 2.35; additive splats 2.69; Gaussian-profile blobs 3.29; cosine 6x4 5.16.
Landscape-only decoder for raw var() colours (raw / brotli): hard cells 666/181 B; backdrop 762/205; bilinear 773/216; SVG-key 1466/473 (about 800 B is the filter URL); cone blobs 1553/201; Gaussian blobs 7891/475; sub-bands K=4 5000/400; additive splats 10397/626; cosine 6x4 16471/1093.

**Evidence.** bench/lab/render/artefacts.mjs (smoothness), bench/lab/render/p06-paintcost.mjs (cost, 150 placeholders, median of 3), runall.mjs output (decoder sizes); zoomed crops with Laplacian maps via bench/lab/render/zoom.mjs.

**Impact.** Blur routes look like the oracle; alpha-over blobs get there in dE but not visually. Hard cells are the cheapest thing to decode and paint: H layers of W stops instead of W*H radial gradients.

**Caveats.** Paint cost is software raster in headless Chromium; GPU raster will differ. Decoder sizes exclude any real bit-unpacking and cover one orientation only. The crease index at 128px is coarse and does not cleanly separate grain from creases.

#### Bare img true Gaussian blur: alpha-keyed SVG filter

*Status: verified-in-chromium*

Paint the placeholder as hard cells at alpha 0.8 and put one constant filter on the img. The filter blurs everything, forces alpha to 1 (unpremultiplying renormalises the blur at the box edges, so no dark borders), clips to the element's painted shape (border-radius survives), then composites only the fully opaque source pixels on top. A loaded opaque image came back with 0 of 60,000 samples changed at DPR 1; the placeholder is a true Gaussian with sigma relative to the box (primitiveUnits=objectBoundingBox), identical at 200px and 400px widths and at DPR 2.

**Evidence.** bench/lab/render/p02-svgkey.mjs and p03-svgkey2.mjs (identity, border-radius corner stays page colour, DPR 2); benchmarked as lab-render-svgkey-* (8.27 / 7.04 / 5.74 solved).

**Impact.** This is the 'hard cells in, smooth image out' primitive on a bare img. It replaces W*H radial layers with H row layers, and the same filter could host other fixed post-processing.

```css
[style*="--c0:"]{background:linear-gradient(90deg,var(--c0) 25%,var(--c1) 0 50%,var(--c2) 0 75%,var(--c3) 0) 0 0/100% 33.3333% no-repeat, /* one such row tile per grid row; colours must carry alpha .8, e.g. #rrggbbcc or rgb(from X r g b/.8) */ ...;
filter:url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><filter id="f" color-interpolation-filters="sRGB" primitiveUnits="objectBoundingBox" x="0" y="0" width="1" height="1"><feGaussianBlur stdDeviation="SX SY"/><feComponentTransfer result="b"><feFuncA type="linear" slope="999"/></feComponentTransfer><feComponentTransfer in="SourceAlpha" result="m"><feFuncA type="linear" slope="2"/></feComponentTransfer><feComposite in="b" in2="m" operator="in" result="p"/><feComponentTransfer in="SourceGraphic"><feFuncA type="linear" slope="5" intercept="-4"/></feComponentTransfer><feComposite in2="p"/></filter></svg>#f')}
/* SX = sigma/W, SY = sigma/H as fractions of the box, sigma about .35-.5 cell; URL-encode < > " # (see keyFilterUrl in bench/lab/render/lib.mjs) */
```

**Caveats.** Uses a constant data: URL in the decoder, which the bench rules allow but require calling out. The filter stays active after load (measured 1.5 ms per 240x160 in software raster). Images with partial transparency break: pixels below about 80% alpha are replaced by blur (fully transparent regions stay transparent). It occupies the element's filter property, clips to the border box (outer shadows and outlines are cut) and creates a stacking context. Output carries +-1-2 levels of noise from 8-bit premultiplied maths. Mask slope must be about 1.6/alpha or anti-aliased seams between row tiles show through (cost 0.05 dE before the fix). Firefox and Safari support for data: URL filter references was not tested.

#### Wrapper route: hard cells behind, backdrop-filter on the child

*Status: verified-in-chromium*

backdrop-filter on an img does not blur its own background (verified), but it blurs the parent's. Hard cells on a wrapper plus backdrop-filter on the img child gives a Gaussian with mirrored edges (the mirror edge model fits best: mean error 0.9-1.1 levels), and an opaque loaded image simply covers it. It was the smoothest result measured (crease index 2.20 vs oracle 2.10). backdrop-filter also accepts the SVG url() filter with box-relative sigma, which removes the need for container units.

**Evidence.** bench/lab/render/p01-facts.mjs (own background untouched, parent blurred, loaded child covers), validate.mjs (edge model), p07-backdrop-url.mjs (CSS.supports true and same profile at 200px and 400px); benchmarked as lab-render-backdrop-* with an <i> child standing in for the img (8.28 / 7.04 / 5.80 solved).

**Impact.** Pure-CSS Gaussian with no data: URL and the smallest smooth decoder (762 B raw / 205 B brotli at 6x4). Costs a wrapper (11 bytes for <div></div>, or nothing where a picture / a / figure already wraps the img, since custom properties inherit).

```css
.w{background:<hard row tiles, opaque>;container-type:size}
.w>img{display:block;width:100%;height:100%;backdrop-filter:blur(calc(50cqw/W))} /* sigma .5 cell */
/* or without container units: backdrop-filter:url('data:image/svg+xml,...<feGaussianBlur stdDeviation="SX SY"/><feComponentTransfer><feFuncA type="linear" slope="999"/></feComponentTransfer>...#f') with primitiveUnits="objectBoundingBox" */
```

**Caveats.** container-type:size needs the wrapper to have a definite size. The backdrop blur is still evaluated behind the loaded image. Not tested with a real loading img in the harness, only with a stand-in child.

#### Exact bilinear with one masked pseudo-element, any grid size

*Status: verified-in-chromium*

True bilinear cannot be built from 1D gradient layers on one surface, because it needs colour varying in x under alpha varying in y. One masked surface is enough for any H: the element paints the odd rows as opaque horizontal gradient bands (each band 2 cells tall), ::before paints the even rows the same way and is masked by a vertical tent that is 1 at even row centres and 0 at odd ones. Result matches a bilinear model to mean 0.38 levels. H gradient layers of W stops in total. 'in oklab' on the row gradients changes nothing measurable (8.70 / 7.43 / 6.11 both ways).

**Evidence.** validate.mjs (bilin 4x3: mean 0.38, max 3); lab-render-bilin-* and lab-render-bilinoklab-*.

**Impact.** Cheapest paint of the smooth options (0.49 ms) and a tiny decoder, but visible creases at cell centres; solved dE equals the best measured.

```css
[style*="--c0:"]{background:linear-gradient(90deg,var(--c4) 12.5%,var(--c5) 37.5%,var(--c6) 62.5%,var(--c7) 87.5%) 0 50%/100% 66.667% no-repeat}
[style*="--c0:"]::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,var(--c0) 12.5%,var(--c1) 37.5%,var(--c2) 62.5%,var(--c3) 87.5%) 0 -50%/100% 66.667% no-repeat,linear-gradient(90deg,var(--c8) 12.5%,var(--c9) 37.5%,var(--c10) 62.5%,var(--c11) 87.5%) 0 150%/100% 66.667% no-repeat;mask:linear-gradient(#000 16.667%,#0000 50%,#000 83.333%)}
/* 4x3; band j: size 100% x 2/H, position-y = ((j-.5)/H)/(1-2/H) */
```

**Caveats.** Needs a non-replaced element (no pseudo-elements on img, verified). In real markup the pseudo must sit under the img (z-index:-1 with isolation on the wrapper). The band position formula divides by zero at H=2.

#### Easing: colour hints work, plateau stops do not help

*Status: verified-in-chromium*

Splitting each segment at its middle (a 50% color-mix stop) and putting a colour hint in each half gives an S-curve with zero slope at cell centres. At 6x4 solved: dE 6.97-6.99 (bilinear 6.96), crease index 3.2-3.5 (bilinear 3.63), but the look turns boxy and Chromium's hint approximation adds its own small kinks (model error up to 16 levels). Double-position 'plateau' stops (15% of a cell) are worse than plain bilinear: 7.02 dE and crease index 3.83.

**Evidence.** lab-render-bilinease2-*, lab-render-bilinease17-6x4-s, lab-render-bilinp15-*; validate.mjs with ease 2 and 1.7.

**Impact.** Easing inside gradients is not worth its decoder bytes (2150 B vs 773 B at 6x4); a blur route removes creases properly.

```css
linear-gradient(90deg in srgb, var(--c0) 8.33%, 14.2%, color-mix(in srgb,var(--c0),var(--c1)) 16.67%, 19.1%, var(--c1) 25%, ...) /* hint at a+(m-a)*0.5^(1/p), then m+(b-m)*(1-0.5^(1/p)), p about 1.7-2 */
```

#### Additive Gaussian splats on a bare img with difference blending (no filter)

*Status: verified-in-chromium*

`difference` computes |B-S|, an exact subtraction while B>=S. Starting from a white background colour, each cell is an opaque radial gradient from (weight x colour) to black, blended with difference; the accumulator then holds 1 - sum. One white difference layer inverts it back to the sum, and two color-dodge layers with 1D gradients divide by the edge falloff. The result is an order-independent additive kernel sum, i.e. the Gaussian-blur look, with none of the alpha-over halo artefacts. Matches the float model to mean 1.3-1.8 levels. Solved: 8.20 / 6.99 / 5.68.

**Evidence.** validate.mjs with addgauss (mean 1.68-1.85, max 9); lab-render-addgauss-*; zoom.mjs crop against SVG-key and alpha-over blobs.

**Impact.** The best bare-img option when an SVG filter is not acceptable: visually equal to the blur routes apart from fine dither grain.

```css
background: linear-gradient(180deg in srgb, <1-Ey stops>), linear-gradient(90deg in srgb, <1-Ex stops>), linear-gradient(#fff,#fff),
  radial-gradient(RX RY at CX CY in srgb, color-mix(in srgb,var(--c0) 57.49%,#000), color-mix(in srgb,var(--c0) 54.16%,#000), ... ,#000), /* one per cell; sigma .55 cell, radius 1.5 cells, 8 segments */ ... #fff;
background-blend-mode: color-dodge, color-dodge, difference /* white */, difference /* x cells */;
```

**Caveats.** N+3 layers; decoder 10.4 KB raw / 626 B brotli at 6x4; paint 2.7 ms. Dither from about 7 overlapping gradient layers accumulates into +-2-4 levels of fixed pixel-scale grain. The edge color-dodge doubles values at the border (one bit lost there). 'in srgb' is mandatory because of the color-mix stops.

#### Exact signed cosine (DCT) synthesis on a bare img

*Status: verified-in-chromium*

cos(pi u x)cos(pi v y) = 1/2[cos(pi(ux+vy)) + cos(pi(ux-vy))], and each term is a diagonal ridge, i.e. a repeating-linear-gradient 'to bottom right' or 'to top right' in a tile of 200%/u by 200%/v (the magic-corner rule makes it aspect-independent). A signed term a*cos is written as |a| minus a non-negative layer |a|(1 - sgn(a)cos), which is subtracted with difference; a final color-dodge by grey (1-alpha) restores range. Single ridges match the model to mean 0.33 levels. A full 4x3 set (17 layers) scores 8.18, 6x4 (38 layers) 6.92, triangular 8x6 (30 coefficients, 46 layers) 6.37. For comparison the existing BlurHash oracles score 9.64 (4x3) and 8.71 (6x4).

**Evidence.** bench/lab/render/dct.mjs, p04b-dct-debug.mjs (per-ridge error), p04-dct.mjs (full chain vs float model), lab-render-dctdiff-{4x3,6x4,tri6x4,tri8x6}.

**Impact.** Makes ThumbHash / BlurHash-style frequency encodings renderable on a bare img with exact signed sums, smooth by construction. Per coefficient it is about as efficient as a solved grid (16 coefficients 7.51, sitting between 12 colours at 8.19 and 24 at 6.96), so any gain has to come from coarser quantisation of high frequencies and chroma.

```css
/* ridge (u,v), p = colour at phase 0, q = colour at phase pi: p = 2*max(0,-a), q = 2*max(0,a) per channel (swap for additive-phase layers) */
repeating-linear-gradient(to bottom right in srgb, P 0%, color-mix(in srgb,P 85.36%,Q) 6.25%, color-mix(in srgb,P,Q) 12.5%, color-mix(in srgb,P 14.64%,Q) 18.75%, Q 25%, ...mirror..., P 50%) 0 0/calc(200%/u) calc(200%/v)
/* stack bottom to top: base colour C; subtractive ridges (difference); #fff (difference); additive ridges (difference); #fff (difference); offset beta (difference); grey 1-alpha (color-dodge) */
```

**Caveats.** Heavy: 5.2 ms paint and 16.5 KB raw / 1.1 KB brotli decoder at 6x4, before any coefficient unpacking. Layers must alternate between subtractive and additive phases or dither error reaches mean 4-14 levels; with alternation it is 1-3. The encoder has to simulate the chain to pick the offset and range compression (alpha fell to 0.41-0.6 on high-contrast images, costing about one bit). The 8-segment cosine is an approximation, so coefficients must be fitted against that exact basis.

#### Chromium dithers gradients, and the error accumulates in difference chains

*Status: verified-in-chromium*

A 100-to-110 grey gradient over 384px shows 137 non-monotonic steps, and a flat rgb(100.5) gradient renders as exactly half 100 and half 101, so gradients get ordered dither. Solid colours are rounded instead (100.5 gives 101) and hard stops are clean. The pattern depends only on position (difference of two identical gradients is exactly 0), so across N difference layers the systematic part adds up linearly: 17 layers gave mean error 3.9-6.2 levels, 38 layers 7-14. Alternating layers between the subtractive and additive phase cut that to 1.0-1.9 and 1.8-3.1.

**Evidence.** bench/lab/render/p05-precision.mjs; p04-dct.mjs with balanced false vs true.

**Impact.** Harmless for alpha-over stacks, where it hides banding, but any exact-arithmetic blend chain must balance phases or keep the overlapping layer count low.

**Caveats.** Measured in headless Chromium 158; GPU raster may dither differently. A cancellation idea using extra near-flat 'null' gradient layers was reasoned but not tested.

#### Non-legacy stop colours silently switch gradients to Oklab

*Status: verified-in-chromium*

A gradient whose stops are all legacy sRGB colours interpolates in sRGB; as soon as one stop is color-mix(), color() or oklab(), the default becomes Oklab. An 8-segment cosine built from color-mix(in srgb, ...) stops was off by mean 2.3 and max 12 levels until 'in srgb' was added to the gradient (then mean 0.34, max 1).

**Evidence.** p04b-dct-debug.mjs before and after adding 'in srgb'. The rule and the CSSWG's June 2025 decision to keep legacy-only gradients in sRGB are from https://lists.w3.org/Archives/Public/public-css-archive/2025Jun/0142.html and MDN color-interpolation-method.

**Impact.** Any decoder that computes stop colours with color-mix(), relative colour producing non-legacy output, or oklab() and relies on linear sRGB maths (blend arithmetic, solved models) must write 'in srgb' explicitly. For plain grid interpolation the choice of space did not move dE.

```css
linear-gradient(90deg in srgb, color-mix(in srgb,var(--p) 85.36%,var(--q)) 12.5%, ...)
```

#### Low-alpha layer stacks lose precision

*Status: verified-in-chromium*

Every background layer is composited into 8 bits. 50 solid layers of 1% white over black gave 82 where the exact value is 100.7; 20 layers of 5% gave 159 vs 163.6. Stacks of 12-48 gradient blobs with ordinary alphas stayed within mean 0.6-0.8 levels of the float model.

**Evidence.** p05-precision.mjs; validate.mjs for blob stacks.

**Impact.** Avoid designs that build values from many layers below about 5% alpha. Averaging N layers and scaling back up loses log2(N) bits; the difference trick loses none.

**Caveats.** Tested with solid layers; dithered gradient layers may fare better.

#### Nothing smooths a hard-stop gradient by scaling

*Status: verified-in-chromium*

A two-colour hard-stop gradient had 0 intermediate pixels under every scaling trick tried: image-set(gradient 0.02x), tiny background-size with zoom:100, -webkit-cross-fade of gradients, image-rendering, and border-image with a gradient source and 'fill' at two slice settings. Gradients are always rasterised at destination resolution.

**Evidence.** p01-facts.mjs, 'scaling' block.

**Impact.** Rules out the cheapest imagined route; only real blur (filter / backdrop-filter / box-shadow) or smooth kernels interpolate.

**Caveats.** Unprefixed cross-fade() does not parse in Chromium 158.

#### Other facts about what paints where on an img

*Status: verified-in-chromium*

(a) Inset box-shadow on an img paints under the image content, and its blurred edge is a true Gaussian step (within 2.2 levels of erf with sigma = blur/2), but each shadow is the complement of a rectangle, so it only yields axis-aligned bands, not a 2D grid. (b) img has no ::before, and display:list-item on it produces no visible ::marker. (c) background-blend-mode accepts the 15 standard modes; plus-lighter is mix-blend-mode only; plus-darker, linear-light and add are not supported anywhere. (d) -webkit-cross-fade accepts gradients and nests, giving exact weighted averages (gradient with red at 50% gave 129,1,1 to 255,127,127; nested three-way gave 64,128,64), but averaging N layers costs log2(N) bits. (e) color-dodge by 50% grey doubles exactly (64 gives 128).

**Evidence.** p01-facts.mjs (inset shadow, pseudo-elements, blend-mode support), p05-precision.mjs (shadow profile, cross-fade), p04b-dct-debug.mjs (color-dodge).

**Impact.** Closes off several candidate primitives and confirms the building blocks used by the difference-based ones: difference for subtract, white difference for invert, color-dodge for multiply.

**Caveats.** Signed sums by hard-light around mid-grey, as shipped, remain an approximation; difference is exact.

#### Kernel overlap makes coarse quantisation cheaper

*Status: verified-by-computation*

JS forward models at 6x4, colours quantised per sRGB channel and refined by discrete coordinate descent, mean dE at unquantised / 16 / 8 / 4 levels: bilinear 6.96 / 7.13 / 7.60 / 9.45; box*Gaussian sigma .35: 6.94 / 7.09 / 7.49 / 9.07; sigma .5: 7.06 / 7.14 / 7.39 / 8.34; sigma .7: 7.47 / 7.51 / 7.62 / 8.16; cone blobs: 7.29 / 7.36 / 7.54 / 8.51; Gaussian-profile blobs: 6.99 / 7.10 / 7.42 / 8.79; hard cells: 7.51 / 7.81 / 8.57 / 11.45. Coordinate descent gains 0.3-0.5 dE over naive rounding at 4 levels.

**Evidence.** bench/lab/render/t-quant.mjs 6x4 (models validated against Chromium by validate.mjs, scored with the harness metric on the model prediction).

**Impact.** At about 2 bits per channel a wider blur (sigma .5-.7 cell) beats bilinear by 1.1-1.3 dE, because overlapping kernels let the encoder diffuse quantisation error. Sigma is a free parameter in the blur routes, so tune it together with bit depth.

**Caveats.** Quantisation was uniform sRGB per channel, not a luma/chroma split. Not rendered in the browser.

#### Sub-band stepped bilinear on a bare img: good dE, visible bands

*Status: verified-in-chromium*

K sub-bands per row, each a horizontal gradient whose stops are color-mix()es of the two neighbouring rows, are exactly bilinear at band centres. K=4 solved scores 8.19 / 6.95 / 5.65 and K=2 8.27 / 7.04 / 5.68, but the crease index is 14.6 and 21.1 against about 3 for blobs, with visible horizontal steps.

**Evidence.** lab-render-strips4-* and lab-render-strips2-*; artefacts.mjs; contact sheet.

**Impact.** Shows the limit of 1D gradient layers clipped to rectangles: each is constant along one axis, so smooth 2D on a bare img without a filter needs radial kernels or blend arithmetic.

**Caveats.** That exact bilinear from alpha-over 1D gradient layers is impossible is a reasoned argument, not a proof.

#### Conic gradients

*Status: reasoned-only*

A conic gradient centred on a grid vertex can paint a 2x2 block of hard cells in one layer, so a W x H hard grid needs (W/2)(H/2) conic layers versus H row layers; rows are fewer for every grid tested. As a smooth primitive a conic has a pinch singularity at its centre.

**Evidence.** Layer counting; the existing lab-carriers-polar6 result (9.72 at 6 colours) is the only measured conic data point and is not mine.

**Impact.** No reason found to prefer conic gradients for grids.

**Caveats.** Not measured in this sweep.

### Candidate methods proposed

#### cells-svgkey (bare img, hard cells + alpha-keyed SVG blur)

Carrier: any existing integer / attr carrier decoding a W x H grid (e.g. luma per cell plus low-resolution chroma). Decode each cell to a colour with alpha .8. Render: H background layers, each a 90deg hard-stop linear-gradient of W colours sized 100% x (100/H)% at y = j/(H-1); plus the constant filter:url(data:...) from keyFilterUrl(sigma/W, sigma/H) in bench/lab/render/lib.mjs. Portrait needs a transposed rule or a rotation bit. Encoder: LS-solve cell values against the box*Gaussian model (boxGauss1D in lib.mjs), then discrete coordinate descent on the quantised levels; tune sigma (.35-.7 cell) with bit depth.

- Per-image bytes: Same payload as whatever grid encoding is chosen; the primitive adds 0 bytes per image. Decoder about 1.2-2.0 KB raw / 410-510 B brotli for the render part.
- Expected quality: Raw-colour ceiling measured: 8.27 (4x3), 7.04 or 6.94 at sigma .35 (6x4), 5.74 (8x6), i.e. at or above the matching grid oracle, with near-oracle smoothness (crease index 2.68 vs 2.10). With 4 levels per channel the model predicts 8.3 at 6x4 for sigma .5.
- Risks: Constant data: URL filter must be declared. Filter stays on after load (about 1.5 ms per placeholder in software raster) and takes over the filter property. Breaks images with partial transparency. Firefox / Safari handling of data: URL filter references untested.

#### cells-backdrop (wrapper, hard cells + backdrop-filter on the img)

Carrier on the wrapper element (custom properties inherit to the img). Wrapper background: the same H hard-cell row layers, opaque. Child img: backdrop-filter:blur(calc(sigma*100cqw/W)) with container-type:size on the wrapper, or backdrop-filter:url(data: SVG filter with objectBoundingBox sigma and alpha slope 999). Encoder: LS-solve against box*Gaussian with mirrored edges (boxGauss1D(..., 'mirror')).

- Per-image bytes: Grid payload plus 11 bytes if a <div></div> wrapper has to be added; 0 extra where a picture, a or figure already wraps the img.
- Expected quality: Measured 8.28 / 7.04 / 5.80 with raw colours; smoothest of all primitives (crease index 2.20). Smallest smooth decoder: 458-1259 B raw / 184-262 B brotli.
- Risks: Needs a wrapper and a definite wrapper size for container units. Backdrop blur keeps running behind the loaded image. Harness test used an <i> stand-in, not a real loading img.

#### addgauss (bare img, no filter, additive Gaussian splats via difference)

Background colour #fff. One opaque radial-gradient per cell (ellipse 1.5/W x 1.5/H of the box at the cell centre, 'in srgb', 8 stops color-mix(in srgb, colour g_i%, #000) with a truncated Gaussian sigma .55 cell scaled so the interior lattice sum is 1), all with background-blend-mode:difference; then linear-gradient(#fff,#fff) with difference; then two color-dodge layers holding 1 minus the 1D edge falloff along x and y. Generator and exact model: DEFS.addgauss in bench/lab/render/prims.mjs. Encoder: plain linear LS on the additive model.

- Per-image bytes: Grid payload only. Decoder 5.7 KB raw / 513 B brotli (4x3) to 20 KB / 931 B (8x6) for the render part.
- Expected quality: Measured 8.20 / 6.99 / 5.68 with raw colours; looks like the blur routes, without the halo artefacts of solved alpha-over blobs.
- Risks: Fixed pixel-scale dither grain of about +-2-4 levels. N+3 layers and 2.7 ms paint at 6x4. One bit of precision lost at the borders. Decoder grows fast with cell count.

#### dctdiff (bare img, ThumbHash-style cosine coefficients via difference)

Payload: DC plus quantised cosine coefficients (triangular set, luma at higher order than chroma), plus about 2 bits for range compression and an offset. Each coefficient becomes one axis ridge or two diagonal ridges (repeating-linear-gradient to bottom/top right in a 200%/u x 200%/v tile, 8-segment cosine from two endpoint colours and color-mix), alternating subtractive and additive phases around two white difference layers, then an offset layer and a color-dodge gain layer. Reference implementation: bench/lab/render/dct.mjs (basisList, ridgeLayerCss, dctCss, dctStyle). The decoder must compute per-channel endpoint colours 2*max(0, +-a) with calc().

- Per-image bytes: Not measured here (coefficients were sent raw). For scale, ThumbHash stores a comparable coefficient set in about 21-25 binary bytes.
- Expected quality: Raw-coefficient ceiling measured: 8.18 with 12 coefficients, 7.51 with 16, 6.92 with 24, 6.37 with 30. Smooth by construction with light grain.
- Risks: Largest decoder (7.4-19.8 KB raw / 0.66-1.3 KB brotli before unpacking) and slowest paint (2.4-5.2 ms). The encoder must simulate the blend chain for headroom; high-contrast images lose about one bit. Whether coarse coefficient quantisation actually beats a solved grid per byte is untested.

#### bilin-mask (div + ::before, exact bilinear)

Element background: odd grid rows as opaque horizontal gradient bands 2 cells tall. ::before: even rows as the same kind of bands, masked by a vertical tent gradient (#000 at even row centres, #0000 at odd). H layers of W stops in total. Generator: DEFS.bilin in prims.mjs. Encoder: LS on bilinear hats.

- Per-image bytes: Grid payload plus the wrapper if the target is an img.
- Expected quality: Measured 8.19 / 6.96 / 5.64, the best dE of the set, but visible creases at cell centres (crease index 3.63). Cheapest smooth paint (0.49 ms) and a 511-1369 B raw decoder.
- Risks: Creases are visible on smooth images. Needs pseudo-element stacking under the img. Less tolerant of coarse quantisation than blur (9.45 vs 8.34 at 4 levels per channel).

#### solved alpha-over blobs (bare img, no filter, small grids)

Keep the current family: one 2-stop radial-gradient(colour, transparent) per cell at R about 1.7 cells over a base colour, colours LS-solved against the over-composite. This is what lab-carriers-blob* and lab-priorart-lumagrid already do.

- Per-image bytes: As in the existing carriers methods (e.g. 53 B for 4x3 at 12 bits per colour).
- Expected quality: Measured with raw colours: 8.66 / 7.29 / 5.89 for the 2-stop cone; 8.36 / 7.00 / 5.70 with a 9-stop Gaussian profile at 5x the decoder bytes and 4x the paint cost.
- Risks: Solved colours overshoot and leave visible halos; unsolved it is far off (10.67 at 4x3). Worth keeping only where both a filter and a 10 KB decoder are unacceptable.

### Files

- /home/user/lquip/bench/lab/render/lib.mjs - grid sampling, clamped LS solver, 1D kernels and forward models, hardCellsCss, keyFilterUrl (the alpha-keyed SVG filter)
- /home/user/lquip/bench/lab/render/prims.mjs - all grid primitives as harness method factories (cells, svgkey, svgkeylin, backdrop, bilin with plateau/ease, blob, strips, addgauss) with CSS builder and JS model each
- /home/user/lquip/bench/lab/render/dct.mjs - cosine synthesis via difference blending: basis, LS fit, ridge layer CSS, phase balancing, range/offset simulation
- /home/user/lquip/bench/lab/render/gen.mjs - regenerates bench/methods/lab-render-*.mjs from a spec list (61 methods)
- /home/user/lquip/bench/lab/render/runall.mjs - runs many methods by regex and prints scores plus landscape-only decoder size
- /home/user/lquip/bench/lab/render/validate.mjs - compares each primitive's JS model with the Chromium render
- /home/user/lquip/bench/lab/render/artefacts.mjs - smoothness statistics (crease index) from saved renders
- /home/user/lquip/bench/lab/render/zoom.mjs - full-resolution side-by-side crops with amplified Laplacian maps
- /home/user/lquip/bench/lab/render/show.mjs - prints the landscape decoder CSS of any primitive
- /home/user/lquip/bench/lab/render/t-quant.mjs - quantisation tolerance of the kernels (model only)
- /home/user/lquip/bench/lab/render/t-alpha.mjs - SVG-key noise versus placeholder alpha
- /home/user/lquip/bench/lab/render/p01-facts.mjs - inset shadow paint order, backdrop-filter scope, scaling tricks, blend-mode support, pseudo-elements on img
- /home/user/lquip/bench/lab/render/p02-svgkey.mjs - first alpha-keyed filter probe (identity on loaded image, box-relative sigma)
- /home/user/lquip/bench/lab/render/p03-svgkey2.mjs - refined filter: border-radius, DPR 2, identity check
- /home/user/lquip/bench/lab/render/p04-dct.mjs - full cosine chain versus float model, balanced and unbalanced
- /home/user/lquip/bench/lab/render/p04b-dct-debug.mjs - single ridge accuracy, difference and color-dodge arithmetic
- /home/user/lquip/bench/lab/render/p05-precision.mjs - gradient dithering, low-alpha drift, cross-fade averaging, inset shadow erf profile
- /home/user/lquip/bench/lab/render/p06-paintcost.mjs - rough paint cost per placeholder
- /home/user/lquip/bench/lab/render/p07-backdrop-url.mjs - backdrop-filter with an SVG url() filter
- /home/user/lquip/bench/lab/render/probe.mjs - shared Playwright screenshot / pixel readback helper
- /home/user/lquip/bench/methods/lab-render-*.mjs - 61 generated harness methods plus 4 hand-written lab-render-dctdiff-* methods; results in bench/out/lab-render-*/

### Sources

- https://leanrada.com/notes/css-only-lqip/
- https://lists.w3.org/Archives/Public/public-css-archive/2025Jun/0142.html
- https://developer.mozilla.org/docs/Web/CSS/color-interpolation-method
- https://issues.skia.org/40036877
- https://codereview.chromium.org/1391303002
- https://css-tricks.com/?p=235423
- https://www.mux.com/blog/blurry-image-placeholders-on-the-web
- https://www.npmjs.com/package/blurhash-to-css

## Codec (rate-distortion, CSS-independent) (`bench/lab/codec/`)

I built an offline codec lab (bench/lab/codec/, 20 experiments, 72 oracle methods lab-codec-*.mjs) and measured a rate-distortion frontier with the real harness metrics; my fast scorer reproduces `bun bench/run.mjs` to within 0.01 dE. Nothing here was rendered in CSS: every number is a codec oracle, either with an ideal continuous basis or with bilinear interpolation between a small node grid driven by one constant matrix.

- **Best codec at every budget:** a fixed PCA basis trained on 958 held-out picsum photos (corpus photos excluded), Lloyd-Max scalar quantisers, greedy bit allocation, a 2-bit per-image gain, and guaranteed bits for the a/b DC ("pcas"). Harness dE / SSIM / PSNR: 20b 9.93 / 0.322 / 16.41; 32b 8.83 / 0.397 / 17.12; 48b 8.08 / 0.452 / 17.63; 64b 7.57 / 0.506 / 18.05; 96b 6.94 / 0.587 / 18.60; 128b 6.49 / 0.631 / 19.06. The shipped 20 bits score 13.60 / 0.230 / 14.43.
- **The baseline's 20 bits are almost entirely wasted:** an unquantised flat colour scores 13.33, better than the shipped 13.60. A good 20-bit codec matches the unquantised 3x2 bicubic oracle (9.97).
- **Cheapest route at 16-28 bits:** the optimal luma components there are all (u,0) or (0,v) cosines, so L(x,y) = f(x) + g(y). A separable DCT layout rendered as two crossed 1-D gradients with 4+5 stops and flat chroma scores 10.10 at 20 bits and 9.56 at 24 bits, with no 2-D node grid.
- **Bilinear is nearly free:** with least-squares-fitted nodes it costs only 0.02-0.05 dE against bicubic. The harness "oracle-grid" numbers are not ceilings; LS/L1-fitted nodes beat them by 0.3-0.7 dE.
- **Render-node count is the binding constraint for transform codecs:** 20b needs about 5x4 luma nodes, 48-64b needs 8x6, 96-128b needs 12x8; chroma never needs more than 2x2.
- **Joint encoding against the actual decoder is worth 0.17-0.22 dE for transform and grid codecs, and 0.3-1.1 dE for endpoint, DC+delta and cross layouts.**
- **Caveat on the metric:** mean dE and SSIM are luma-dominated, so the dE-optimal allocation gives chroma only 2 bits at 20 bits and strawberries render grey-brown. Reserving 3+3 bits for the a/b DC costs at most 0.06 dE (and is slightly better at 32-48b) and cuts the worst colour cast from 12.8 to 2.5.
- **Dead ends:** residual VQ with a stylesheet codebook, mixed-radix level counts, a portrait-specific basis, joint Lab PCA, and angled-gradient / Gaussian-blob / palette models all gave 0.2 dE or less, or were dominated.

### Findings

#### Rate-distortion frontier (official harness, 48 images)

*Status: verified-by-computation*

dE / SSIM / PSNR per codec and budget. Columns: pcas = PCA + 2-bit gain + chroma-safe (recommended); pcag = PCA + gain, dE-optimal chroma; pca = PCA only; dct = variance-ordered DCT; grid = L node grid + flat or 2x2 chroma, bilinear; bc = two endpoint colours + per-node weights, bilinear.

| bits | pcas | pcag | pca | dct | grid | bc |
|---|---|---|---|---|---|---|
| 16 | - | 10.49/.329/16.10 | - | - | - | - |
| 20 | 9.93/.322/16.41 | 9.87/.338/16.48 | 10.03/.340/16.43 | 10.19/.321/16.29 | 10.69/.265/15.99 | 11.59/.247/15.45 |
| 24 | - | 9.53/.364/16.67 | - | - | - | - |
| 32 | 8.83/.397/17.12 | 8.95/.401/17.11 | 9.05/.394/17.04 | 9.16/.386/16.97 | 9.54/.336/16.61 | 9.83/.318/16.48 |
| 40 | - | 8.48/.425/17.37 | - | - | - | - |
| 48 | 8.08/.452/17.63 | 8.22/.467/17.60 | 8.34/.461/17.56 | 8.38/.432/17.51 | 8.91/.378/17.06 | 8.77/.372/17.07 |
| 64 | 7.57/.506/18.05 | 7.61/.504/18.04 | 7.77/.509/18.02 | 7.88/.488/17.89 | 8.50/.473/17.40 | 8.14/.462/17.59 |
| 80 | - | 7.27/.558/18.39 | - | - | - | - |
| 96 | 6.94/.587/18.60 | 6.96/.586/18.61 | 7.08/.583/18.58 | 7.21/.560/18.50 | 7.72/.485/17.92 | 7.44/.551/18.24 |
| 128 | 6.49/.631/19.06 | 6.51/.631/19.04 | 6.61/.626/18.97 | 6.72/.602/18.90 | 7.12/.568/18.51 (129b) | 7.04/.600/18.59 |

Separable layout rendered as two crossed 1-D gradients (seps): 16b 10.59/.271/16.03 (4+5 stops); 20b 10.10/.304/16.34 (4+5); 24b 9.56/.335/16.61 (5+6); 28b 9.33/.357/16.72 (5+6); 32b 9.15/.375/16.86 (5+6).

Reference points: baseline 13.60/.230/14.43; unquantised bicubic oracles 3x2 9.97, 4x3 8.42, 6x4 7.15, 8x6 5.82. So 20 bits matches the 3x2 oracle, about 42 bits the 4x3 oracle, about 90 bits the 6x4 oracle.

**Evidence.** `bun bench/run.mjs lab-codec-<key>` for every cell. Raw output in bench/lab/codec/harness-results.out, harness-safe.out, harness-nodes.out, harness-seps.out and compare-codec.out. Fast in-lab scorer validated against the harness in e01-validate.mjs.

**Impact.** The transform codec beats a same-bit node grid by 0.45-0.9 dE at every budget, roughly a 30-40% bit saving. The curve is flat: 6.4x the bits (20 to 128) buys 3.4 dE, because the remaining error is un-coded high-frequency energy.

**Caveats.** All oracles, not CSS. The encoder fits the same 32px downscale the dE metric uses. The pcas/pcag/pca/dct columns use the ideal continuous basis; see the render-node finding for what a bilinear node grid costs.

#### The shipped 20 bits score worse than a flat colour

*Status: verified-by-computation*

- Best unquantised flat colour: dE 13.33 (L1 fit) / 13.63 (mean colour). Shipped baseline: 13.60.
- The shipped 8-bit base-colour quantiser alone, used as a flat colour: 14.95. Its a/b step is 0.0875 while the corpus chroma-DC standard deviation is about 0.02-0.03, and L has only 4 levels.
- Same bit layout and shipped level tables, but ideal bilinear 3x2 rendering and joint encoding: 11.19.
- Same layout with trained Lloyd tables: 10.65.
- Optimal 20 bits: 9.87 (pcag-20) / 9.93 (pcas-20).

Decomposition of the 3.7 dE gap: about 2.4 from rendering and encoder (hard-light blobs, dominant-colour base, independent rounding), about 0.55 from quantiser ranges, about 0.75 from layout and transform.

**Evidence.** bench/lab/codec/e14-misc.mjs (e14.out) and e05-rd-grid.mjs (the DC@2+L3x2Δ@2 ab@3/3 row); harness run of lab-codec-pcag-20 and lab-codec-pcas-20.

**Impact.** At an unchanged 20 bits (and unchanged ~21 bytes of markup if the integer carrier is kept) dE can go from 13.60 to about 9.9-10.1 and SSIM from 0.23 to 0.30-0.34.

**Caveats.** The 11.19 figure models the shipped tables with an additive bilinear delta model, not the real hard-light compositing.

#### Bilinear is almost free once nodes are least-squares fitted; the harness oracles are not ceilings

*Status: verified-by-computation*

Unquantised, same grid for L/a/b, LS-fitted nodes in Oklab, bilinear with cell-centred clamped nodes vs Catmull-Rom:

| grid | bilinear | bicubic | L1-fit bicubic | harness oracle |
|---|---|---|---|---|
| 3x2 | 9.61 | 9.59 | 9.28 | 9.97 |
| 4x3 | 8.15 | 8.10 | 7.80 | 8.42 |
| 6x4 | 6.91 | 6.87 | 6.60 | 7.15 |
| 8x6 | 5.59 | 5.56 | 5.32 | 5.82 |
| 12x8 | 4.42 | 4.38 | - | 4.61 |

- Corner-aligned nodes (0..1 inclusive) are worse than cell-centred by 0.10-0.17 dE.
- Nearest / flat cells cost about +0.7.
- B-spline, Gaussian-blob and DCT kernels are within 0.03 of bicubic.
- Interpolating in gamma sRGB instead of Oklab costs 0.02 or less.
- For quantised grids, bilinear is equal or slightly better than bicubic.

**Evidence.** bench/lab/codec/e02-kernels.mjs (e02.out), e05-rd-grid.mjs (e05.out).

**Impact.** A CSS renderer only needs true bilinear interpolation between cell-centred nodes; chasing smoother kernels buys under 0.05 dE. The encoder must fit node values by least squares against the interpolating kernel rather than box-sampling.

```css
node i of n sits at t=(i+0.5)/n; value at t: u=clamp(t*n-0.5, 0, n-1), i0=floor(u), f=u-i0, v=(1-f)*node[i0]+f*node[i0+1]
```

#### Spend bits on luma, and code it in a transform basis

*Status: verified-by-computation*

Training variances (x1e-4, Oklab): L total 483 (DC 221, first vertical AC 77, then 28, 28, 22, 11, 9); a total 6.3 (DC 3.7); b total 14 (DC 8.1). All chroma variance is smaller than the third luma coefficient.

- Unquantised 18 degrees of freedom as a 3x2 Lab grid: 9.59. The same 18 as variance-ordered DCT (16 L + 2 chroma): 8.11. As PCA: 8.05.
- Unquantised K-term PCA (LS fit): K=8 9.73, 12 9.03, 16 8.21, 20 7.90, 24 7.53, 36 6.81, 48 6.31.
- PCA beats DCT by 0.05-0.15 dE and about +0.02 SSIM at equal bits.
- Joint Lab PCA is no better than separate L/a/b PCA.
- Lloyd-Max tables beat the best symmetric uniform quantiser by 0.11-0.25 dE (heavy tails).
- A 2-bit per-image gain on all non-DC levels gives -0.10 to -0.17 dE at most budgets.
- A chroma weight of 2 in the allocation gives -0.15 to -0.2 dE against pure MSE allocation.

**Evidence.** bench/lab/codec/train.mjs, e03-kterm.mjs, e04-rd-transform.mjs, e07-gain-uniform.mjs (the e03/e04/e07 .out files).

**Impact.** This defines the recommended layouts and explains why any 'RGB colour per cell' scheme is inefficient.

```css
Lab(x,y) = mean(x,y) + sum_k value_k * phi_k(x,y); value_k = levels_k[index_k] * (k is DC ? 1 : gain[g]); phi_k(x,y) = sum_d V[k][d]*c(u_d)*c(v_d)*cos(pi*u_d*x)*cos(pi*v_d*y), c(0)=1, c(n>0)=sqrt(2), x,y in [0,1]
```

**Caveats.** The e03, e04, e07, e08 and e11 output files were produced before I switched portrait handling from transpose to stretch; their absolute dE values are 0.1-0.18 higher than the final layouts. Relative conclusions are unchanged.

#### At 16-28 bits the optimum is separable: two crossed 1-D gradients

*Status: verified-by-computation*

The first six luma principal components are, to 0.93-0.97 correlation, the cosines (0,0), (0,1), (1,0), (0,2), (2,0), (0,3). No cross term (1,1) is worth a bit until about 28 bits.

A DCT layout restricted to u=0 or v=0 luma components, with 2-bit gain and chroma-safe DC, rendered as f(x) on a few bilinear stops plus g(y) on a few bilinear stops:

| bits | ideal | crossed gradients | best 2-D codec |
|---|---|---|---|
| 16 | 10.55 | 10.59 (4+5 stops) | 10.49 |
| 20 | 10.05 | 10.10 (4+5) | 9.87-9.93 |
| 24 | 9.53 | 9.56 (5+6) | 9.53 |
| 28 | 9.30 | 9.33 (5+6) | - |
| 32 | 9.12 | 9.15 (5+6) | 8.83 |
| 40 | 8.88 | 8.91 (8+10) | 8.48 |

Above about 32 bits the separable model falls behind.

**Evidence.** bench/lab/codec/e20-separable.mjs (e20.out); harness runs lab-codec-seps-20-x4y5 = 10.10, seps-24-x5y6 = 9.56, seps-16-x4y5 = 10.59 (harness-seps.out); unquantised check in e14-misc.mjs.

**Impact.** A 20-bit decoder needs only 9 gradient stops, each a 2-4 term sum, instead of a 2-D node grid, and loses about 0.15 dE against the best 20-bit codec. This is the cheapest route to roughly 10.1 from 13.60 at unchanged payload.

```css
seps-20, MSB to LSB: L(0,0):3  L(0,1):3  L(1,0):2  L(0,2):2  L(2,0):1  L(0,3):1  b(0,0):3  a(0,0):3  gain:2
f(x) = g*(c10*r2*cos(pi*x) + c20*r2*cos(2*pi*x)) - 0.0257*r2*cos(2*pi*x)
g(y) = 0.5637 + c00 + 0.0698*r2*cos(pi*y) - 0.0141*r2*cos(2*pi*y) + g*(c01*r2*cos(pi*y) + c02*r2*cos(2*pi*y) + c03*r2*cos(3*pi*y))
r2 = sqrt(2); a = 0.0002 + ca; b = 0.0060 + cb; gain g in [0.37214, 0.65678, 0.9558, 1.44367]
levels: c00 [-0.28029,-0.17951,-0.09409,-0.02886,0.03544,0.10557,0.18315,0.29322]; c01 [-0.21747,-0.14364,-0.08779,-0.03493,0.015,0.06649,0.12073,0.18678]; c10 [-0.09009,-0.02114,0.02114,0.09009]; c02 [-0.08612,-0.03003,0.02143,0.08244]; c20 [-0.03932,0.03699]; c03 [-0.03334,0.02196]; cb [-0.12503,-0.07274,-0.0373,-0.01141,0.00839,0.0302,0.05817,0.16514]; ca [-0.06304,-0.03554,-0.01776,-0.00216,0.01307,0.03262,0.0594,0.12306]
```

**Caveats.** I evaluated exact addition of the two gradients in Oklab L. How CSS adds two background layers (50%-alpha average, hard-light, plus-lighter) is unverified; the encoder should be re-optimised against whatever blend is used.

#### How many bilinear render nodes a transform codec needs

*Status: verified-by-computation*

Rendering the PCA codec through a cell-centred bilinear node grid, with one fixed LS-projected coefficient-to-node matrix for all aspect ratios and encoding against that renderer:

| layout | nodes (L, chroma) | dE | ideal |
|---|---|---|---|
| pcas-20 | 4x3, flat | 10.16 | 9.93 |
| pcas-20 | 5x4, flat | 9.98 | 9.93 |
| pcas-32 | 6x4, 2x2 | 8.93 | 8.83 |
| pcas-48 | 6x4, 2x2 | 8.32 | 8.08 |
| pcas-48 | 8x6, 2x2 | 8.13 | 8.08 |
| pcas-64 | 8x6, 2x2 | 7.70 | 7.57 |
| pcas-96 | 8x6, 2x2 | 7.12 | 6.94 |
| pcas-96 | 12x8, 2x2 | 7.00 | 6.94 |
| pcas-128 | 12x8, 3x2 | 6.58 | 6.49 |

- Chroma never needs more than 2x2 nodes.
- An LS-projected matrix plus joint encoding recovers 0.1-0.5 dE over point-sampling the basis at node centres.
- One matrix for every aspect ratio costs under 0.01 dE against per-aspect matrices.

**Evidence.** bench/lab/codec/nodes.mjs, e11-render-nodes.mjs, e17-fixed-matrix.mjs (e17-safe.out); harness runs lab-codec-pcas-*-n* (harness-safe.out).

**Impact.** If CSS can only afford 6x4 luma nodes, a 96-bit PCA codec (7.66 in e11) is no better than a 6x4 grid or endpoint codec (7.58-7.72). The transform advantage needs about 2x more render nodes than a same-bit grid codec would use.

**Caveats.** Decoder constants (matrix + level tables, before exploiting left-right symmetry, which roughly halves the matrix): pcas-20 on 5x4: 144 + 44 (2.5 kB as JSON); pcas-48 on 8x6: 1032 + 124 (11 kB); pcas-96 on 12x8: 3876 + 268 (35 kB). A DCT basis evaluated separably needs about half the terms. CSS size is not measured.

#### The dE metric starves chroma; chroma-safe layouts fix it for free

*Status: verified-by-computation*

The dE-optimal 20-bit layout gives chroma only 2 bits (b DC), so saturated images lose their hue: strawberries (p-square-1) render grey-brown, with a worst mean colour cast of 12.8 dE units.

Reserving 3 bits each for the a and b DC:

| bits | dE-optimal | chroma-safe | worst cast |
|---|---|---|---|
| 20 | 9.87 | 9.92 | 12.8 -> 2.5 |
| 32 | 8.95 | 8.83 | 8.1 -> 2.7 |
| 48 | 8.21 | 8.11 | 8.0 -> 2.6 |

At 64 bits and above the dE-optimal allocation already has 3 or more bits on each.

Raising the chroma weight in the allocation to 6 (more a/b AC components) costs about +0.15 dE and -0.03 SSIM and lowers mean chroma error by 0.1-0.25 (pcav-48: 8.22, pcav-96: 7.09).

**Evidence.** bench/lab/codec/e18-chroma-safe.mjs (e18.out), e19-chroma-weight.mjs (e19.out); contact sheet bench/lab/codec/sheet-codec.png, inspected visually.

**Impact.** Recommended layouts are the 'pcas' ones. Anyone optimising purely on mean dE will produce placeholders with wrong hue on colourful images.

**Caveats.** Visually, flat chroma at 20-48 bits still looks less colourful than the unquantised 3x2 colour-grid oracle on multi-coloured images (parrots), even at equal dE. The endpoint codec keeps two real colours and may look better on such images despite a worse dE. The harness has no chroma-specific metric.

#### Measured value of encoder-side joint optimisation

*Status: verified-by-computation*

Independent rounding of LS coefficients vs coordinate descent on the true objective (mean Oklab distance of the actual reconstruction):

| codec | round | joint | gain |
|---|---|---|---|
| pcag-20 | 10.04 | 9.87 | -0.17 |
| pca-48 | 8.53 | 8.34 | -0.19 |
| pcag-48 | 8.43 | 8.22 | -0.21 |
| grid-20 | 10.91 | 10.69 | -0.22 |
| grid-48 | 9.13 | 8.91 | -0.22 |
| bc-48 | 9.21 | 8.77 | -0.44 |

- Endpoint codec across budgets: -0.33 to -1.07.
- DC + delta layouts (as shipped): -0.33 to -0.65.
- Crossed gradients: -0.3 to -0.7.
- The L1 objective costs 0.1-0.2 dB PSNR.
- For orthogonal bases, L2 coordinate descent equals rounding exactly; the whole gain comes from the L1 objective.
- Fitting in gamma sRGB vs Oklab: 0.02 dE or less.
- Gamut clipping affects 0.97% of reconstructed pixels (pcag-48), which is negligible.
- Portrait handling: for trained transform codecs, stretch the landscape basis rather than transposing it. Stretch is 0.2-1.0 dE better on the 9 corpus portraits and 0.6-1.8 dE better on 96 held-out portrait crops. A portrait-specific basis adds nothing (within 0.13). Plain node grids still prefer transposition (4x3 on portraits: 7.61 vs 8.42).

**Evidence.** Harness runs of the *-round methods; bench/lab/codec/e05, e10, e12, e12b, e12c, e14, e15 .out files.

**Impact.** Any CSS method should encode by coordinate descent against a faithful model of its own decoder; it is cheap (tens of ms) and worth up to 1 dE for non-orthogonal layouts. One basis serves every aspect ratio.

```css
encode: target = image at 32px long side -> Oklab; for each gain g: c = LS fit; idx_k = nearest level; sweep k: pick level minimising squared error until stable; sweep k: pick level minimising sum_p |target_p - recon_p|_2 until stable; keep the gain with lowest cost
```

#### Endpoint + index codec is the best decoder-table-free grid

*Status: verified-by-computation*

Two quantised endpoint colours c0, c1 plus an n-level weight per node of a low-res grid, bilinear between nodes. Joint-encoded, harness dE:

| bits | layout (grid @ weight bits, endpoint L/a/b bits) | dE | SSIM |
|---|---|---|---|
| 20 | 3x2 @1, 3/2/2 | 11.59 | 0.247 |
| 32 | 4x3 @1, 4/3/3 | 9.83 | 0.318 |
| 48 | 4x3 @2, 5/3/4 | 8.77 | 0.372 |
| 64 | 5x4 @2, 5/3/4 | 8.14 | 0.462 |
| 96 | 6x6 @2, 5/3/4 | 7.44 | 0.551 |
| 128 | 8x6 @2, 6/5/5 | 7.04 | 0.600 |

It beats the L-grid + flat-chroma codec by 0.1-0.36 dE from 48 bits up, and loses at 20-32 bits where the endpoints eat the budget. It trails PCA by 0.5-0.7 dE.

**Evidence.** bench/lab/codec/e10-endpoints.mjs (e10.out); harness lab-codec-bc-*.

**Impact.** A no-matrix alternative at 48 bits and above: the payload maps directly to node colours with one color-mix per node, and it carries real spatial chroma.

```css
node_i = color-mix(in oklab, c0, c1 calc(w_i / 3 * 100%))  /* 2-bit weights */
endpoint ranges (uniform, inclusive): L [0.10, 0.98], a [-0.11, 0.13], b [-0.13, 0.15]
```

**Caveats.** The color-mix decode is reasoned, not run in Chromium. Joint encoding is mandatory: independent encoding is 0.33-1.07 dE worse.

#### Dead ends

*Status: verified-by-computation*

- **Residual VQ with a stylesheet codebook:** 20b with five 4-bit stages (1920 constants) 10.03 vs scalar 10.21 in the same setting; 32b 9.31 vs 9.09 (worse). It overfits: coefficient MSE 54-60 on train vs 75-77 held out. A Gaussian rate-distortion estimate puts the theoretical VQ headroom at 20 bits at about 17% MSE (about 9% RMS).
- **Mixed-radix level counts (3, 5, 6... levels):** 0 to -0.13 dE; only useful to fill a decimal-digit budget exactly.
- **Chroma-from-luma (two slopes per image):** unquantised it equals adding two chroma AC components at low K, and gives -0.1 to -0.2 dE at 17+ degrees of freedom; not quantised or tested further.
- **Angled multi-stop gradient, unquantised:** 4 L stops + angle + flat ab (7 DOF) 9.61; 3 Lab stops + angle 9.62; competitive only below about 8 DOF.
- **Base + K Gaussian blobs (matching pursuit, unquantised amplitudes):** K=1 10.23, 2 9.24, 4 8.26, 8 7.51 at roughly 20/30/51/92 bits; at best equal to PCA up to 50 bits, worse above, lower SSIM.
- **Two-colour palette + mix map, unquantised colours:** 4x3 @2b 8.63, 6x4 @2b 7.81; this is the endpoint codec.
- **Quantised crossed node gradients (node values, not DCT):** 20b 10.63, 25b 10.17, 32b 9.84.

**Evidence.** bench/lab/codec/e06, e08, e09, e15, e16 scripts and .out files.

**Impact.** Saves the orchestrator from prototyping big-codebook or exotic parametric decoders; the scalar transform codec is within about 0.2 dE of anything tried.

**Caveats.** VQ was limited by training data (1916 vectors with flips); a much larger training set could shift this somewhat. Gradient and blob numbers are optimistic bounds (unquantised parameters).

### Candidate methods proposed

#### seps-20: separable DCT as two crossed gradients (20 bits)

Carrier: any 20-bit carrier, including the current --lqip integer.

Bit layout, MSB to LSB: L(0,0):3, L(0,1):3, L(1,0):2, L(0,2):2, L(2,0):1, L(0,3):1, b(0,0):3, a(0,0):3, gain:2. Exact Lloyd level tables and the four gain values are in bench/lab/codec/layouts-safe.json under "seps-20" (and in the separable-layout finding's snippet).

Decode: value_k = levels_k[i_k], times gain[g] for every component except L(0,0).
- Horizontal profile f(x) = sum over (u,0) terms of value*sqrt(2)*cos(pi*u*x), plus the mean term -0.0257*sqrt(2)*cos(2*pi*x).
- Vertical profile g(y) = 0.5637 + value00 + sum over (0,v) terms, plus mean terms 0.0698*sqrt(2)*cos(pi*y) - 0.0141*sqrt(2)*cos(2*pi*y).
- a = 0.0002 + value_a, b = 0.0060 + value_b, both flat.

Render: evaluate f at 4 cell-centred x-stops and g at 5 y-stops with calc() and cos(), then draw one horizontal and one vertical linear-gradient and combine them additively in lightness over the flat a/b colour. Stops sit at (i+0.5)/n with clamped ends. The same layout works for every aspect ratio (stretch).

- Per-image bytes: 20 bits; about 21 B with the existing style="--lqip:<int>" carrier, less with a denser carrier.
- Expected quality: Oracle with exactly this 4+5-stop renderer: dE 10.10, SSIM 0.304, PSNR 16.34 (lab-codec-seps-20-x4y5), against baseline 13.60 / 0.230 / 14.43 and the 3x2 oracle 9.97. The 24-bit version (seps-24, 5+6 stops) scores 9.56; the 16-bit version 10.59.
- Risks: CSS has no exact additive blend of two background layers on an <img>; a 50%-alpha average or hard-light changes the maths, so re-run the joint encoder against the real blend. Lloyd tables need a per-coefficient lookup, about 24 constants here; uniform tables cost +0.1-0.25 dE. Not rendered in Chromium by me.

#### pcas-20 on a 5x4 luma node grid (20 bits, best quality)

PCA basis with 2-bit gain and chroma-safe DC.

Bit layout: L0:3, L1:3, L2:2, L3:2, L4:1, L5:1, b0:3, a0:3, gain:2.

Decode: node_L[j] = meanL[j] + sum_k value_k * M[k][j] for 20 nodes (5 columns x 4 rows, row-major, cell-centred); flat a and b. The constant matrix M (6 x 20, left-right symmetric), the mean and all level tables are in bench/lab/codec/decoder-pcas-20-n5x4-c1x1.json.

Render: any true bilinear interpolation of a 5x4 lightness grid over a flat chroma colour.

- Per-image bytes: 20 bits (about 21 B with the current carrier).
- Expected quality: dE 9.98, SSIM 0.325, PSNR 16.37 (lab-codec-pcas-20-n5x4). With 4x3 nodes: 10.16. Ideal basis: 9.93.
- Risks: Needs a 2-D bilinear 5x4 renderer and 144 matrix constants (about 72 after symmetry), for only 0.12 dE over the crossed-gradient version. Chroma is flat.

#### pcas-32 / pcas-48 / pcas-64 transform codec on 6x4 to 8x6 nodes

Layouts in bench/lab/codec/layouts-safe.json. Each entry is one principal component (channel + index k), its bit count and its exact level table, in packing order.
- pcas-32: 13 L components (bits 4,3,2,2,2,2,1,1,1,1,1,1,1), a0:3, b0:3, b1:2, gain:2.
- pcas-48: 21 L components (4,4,3,3,3,2,2,2,2 then twelve 1-bit), a0:3, a1:1, b0:4, b1:2, gain:2.
- pcas-64: 26 L components, a 3+2, b 4+3+1, gain:2.

Decode: node = mean + sum_k value_k * M_k, with non-DC values multiplied by gain[g] in [0.417, 0.672, 0.963, 1.415]. Luma on 6x4 nodes (32b) or 8x6 nodes (48-64b); chroma on 2x2 nodes. Ready-made matrices: decoder-pcas-32-n6x4-c2x2.json, decoder-pcas-48-n8x6-c2x2.json, decoder-pcas-48-n6x4-c2x2.json, decoder-pcas-64-n8x6-c2x2.json. The basis itself, as DCT combinations, is in basis.json.

Render: bilinear luma grid plus bilinear 2x2 a/b grid, combined in Oklab or as a luma layer over a chroma layer.

- Per-image bytes: 32 / 48 / 64 bits. The payload must be split over several integers or a denser carrier.
- Expected quality: With one fixed matrix and bilinear nodes: 32b 8.93 (6x4); 48b 8.13 (8x6) or 8.32 (6x4); 64b 7.70 (8x6). Ideal: 8.83 / 8.08 / 7.57. For comparison the 4x3 unquantised oracle is 8.42, and prior 48-bit CSS grids in the table are around 9.1.
- Risks: Decoder size: 356 / 1032 / 1324 matrix constants plus level tables, roughly halved by left-right symmetry. A DCT variant (dct-48: 8.38 ideal) is separable and structurally cheaper for about +0.1-0.15 dE. CSS evaluation cost is K x nodes multiply-adds (about 1000 at 48 bits); feasibility is unmeasured.

#### pcas-96 / pcas-128 high-fidelity tier

Same scheme with 42-49 L components and 6-9 chroma components (layouts-safe.json). Luma on 12x8 nodes (or 8x6 at 96b), chroma on 2x2 (96b) or 3x2 (128b). Matrices: decoder-pcas-96-n12x8-c2x2.json, decoder-pcas-96-n8x6-c2x2.json, decoder-pcas-128-n12x8-c3x2.json.

- Per-image bytes: 96 / 128 bits.
- Expected quality: 96b: 7.00 on 12x8 nodes, 7.12 on 8x6, 6.94 ideal. 128b: 6.58 on 12x8, 6.49 ideal. This passes the 6x4 unquantised oracle (7.15) and the 8-pixel WebP data-URI reference (7.37 at 161 B).
- Risks: Decoder is 1956-4866 matrix constants; probably too large unless the DCT/separable form or @function loops compress it. Diminishing returns: +32 bits buys about 0.45 dE here.

#### bc-48 / bc-64 / bc-96 endpoint + weight grid (no decoder matrix)

Payload: two endpoint colours in Oklab, each L/a/b quantised uniformly over L [0.10, 0.98], a [-0.11, 0.13], b [-0.13, 0.15], plus one weight per node.
- 48b: endpoints 5/3/4 bits each (24 bits) + 4x3 nodes @2 bits.
- 64b: 5/3/4 + 5x4 @2.
- 96b: 5/3/4 + 6x6 @2.
- 128b: 6/5/5 + 8x6 @2.

Decode: node colour = color-mix(in oklab, c0, c1 calc(w/3*100%)).

Render: bilinear node grid of full colours. Transpose the grid for portrait images.

Encoder (bench/lab/codec/e10-endpoints.mjs, bcEncode): principal-axis initialisation, then coordinate descent over weights and endpoint levels on the true error.

- Per-image bytes: 48 / 64 / 96 / 128 bits.
- Expected quality: 8.77 / 8.14 / 7.44 / 7.04 (lab-codec-bc-*). Better than the L-grid + flat-chroma codec from 48 bits up (8.91 / 8.50 / 7.72 / 7.12), worse than PCA by 0.5-0.7 dE, but it carries spatially varying colour and needs essentially no decoder constants.
- Risks: Images with three or more distinct hues collapse onto one colour axis. Without the joint encoder it is 0.33-1.07 dE worse. The color-mix decode is not verified in Chromium.

#### Encoder upgrade usable by every method

Three changes to any encoder:
1. Fit node or coefficient values by least squares against the method's own interpolation kernel, instead of box-sampling cells.
2. Quantise with tables matched to real data (Lloyd-Max, or at minimum ranges like a in [-0.06, 0.12], b in [-0.13, 0.17], not +/-0.35).
3. Refine all indices jointly by coordinate descent on mean Oklab distance of the real decoder output at about 32 px. For exactness the decoder can be screenshotted once per basis function.

Reference implementation: bench/lab/codec/lib.mjs (fitLS, fitL1, encodeQuant, lloyd).

- Per-image bytes: Unchanged.
- Expected quality: -0.2 dE for orthogonal transform layouts, -0.2 to -0.3 for node grids, -0.3 to -1.1 for endpoint, DC+delta and cross layouts. LS/L1-fitted nodes alone are worth 0.3-0.7 dE over box-sampled nodes at equal grid size.
- Risks: L1 refinement trades about 0.1-0.2 dB PSNR for dE. It needs an accurate model of the CSS renderer.

### Files

- /home/user/lquip/bench/lab/codec/lib.mjs - colour maths, harness-equivalent fast metrics, kernels, LS/IRLS fitting, Lloyd-Max, greedy allocation, coordinate-descent quantised encoder
- /home/user/lquip/bench/lab/codec/layouts-safe.json - RECOMMENDED layouts pcas-{20,32,48,64,96,128}, pcav-* (chroma weight 6), seps-{16,20,24,28,32,40}: component list, bits and exact level tables
- /home/user/lquip/bench/lab/codec/layouts.json - pca/pcag/dct/dctg at 16-128 bits plus grid-* and bc-* layouts with exact levels
- /home/user/lquip/bench/lab/codec/basis.json - trained PCA bases (pcaL/pcaA/pcaB/pcaAB/pcaLAB, 72 vectors each, as rows over the 12x8 DCT list), mean image, DCT variances
- /home/user/lquip/bench/lab/codec/decoder-pcas-20-n5x4-c1x1.json - ready coefficient-to-node matrix, mean and levels for the 20-bit PCA codec on 5x4 nodes (siblings decoder-pcas-*.json for 32/48/64/96/128 bits)
- /home/user/lquip/bench/lab/codec/oracle.mjs - makeOracle(key, {nodes | cross | mode}) used by all bench/methods/lab-codec-*.mjs; includes crossModel (two crossed gradients) and the reference encoder path
- /home/user/lquip/bench/lab/codec/nodes.mjs - turns any linear model into 'fixed matrix + bilinear node grid' form (what CSS can render)
- /home/user/lquip/bench/lab/codec/rd.mjs - transform-codec builder: pool, Lloyd tables, allocation, gain-adaptive codec, encodeCodec
- /home/user/lquip/bench/lab/codec/bases.mjs - DCT / PCA model constructors on top of basis.json
- /home/user/lquip/bench/lab/codec/train.mjs - PCA training on bench/lab/codec/train (958 picsum 96x64 crops, corpus photos excluded by e00-dedupe.mjs and e00b-dedupe-crops.mjs)
- /home/user/lquip/bench/lab/codec/build-layouts.mjs - regenerates layouts.json
- /home/user/lquip/bench/lab/codec/e18-chroma-safe.mjs - buildSafeCodec (guaranteed chroma DC bits) and chroma-cast statistics; writes layouts-safe.json
- /home/user/lquip/bench/lab/codec/e20-separable.mjs - separable (crossed-gradient) layouts and stop-count study
- /home/user/lquip/bench/lab/codec/e10-endpoints.mjs - endpoint + weight codec (bcEncode / bcReconstruct)
- /home/user/lquip/bench/lab/codec/e02-kernels.mjs - kernel, node placement and colour-space study (bilinear vs bicubic)
- /home/user/lquip/bench/lab/codec/e05-rd-grid.mjs - quantised node-grid frontier and DC+delta (shipped-style) layouts
- /home/user/lquip/bench/lab/codec/e11-render-nodes.mjs and e17-fixed-matrix.mjs - render-node count study; e17 exports the decoder-*.json tables
- /home/user/lquip/bench/lab/codec/e14-misc.mjs - baseline waste decomposition, separable model, gamut clipping
- /home/user/lquip/bench/lab/codec/e08-rvq.mjs, e09-parametric.mjs, e15-cross.mjs, e16-mixed-radix.mjs, e06-cfl.mjs, e12*.mjs - negative or secondary results (VQ, parametric models, cross nodes, mixed radix, chroma-from-luma, portrait handling)
- /home/user/lquip/bench/lab/codec/compare-codec.out and harness-*.out - official harness numbers for all 72 lab-codec methods
- /home/user/lquip/bench/lab/codec/sheet-codec.png - contact sheet: source, baseline, 3x2 oracle, pcas-20 (5x4 nodes), pcas-48 (8x6 nodes), bc-48, pcas-128 (12x8 nodes)
- /home/user/lquip/bench/methods/lab-codec-*.mjs - 72 thin oracle methods (pca, pcag, pcas, pcav, dct, grid, bc, seps; -n<RxS> = node-rendered, -x<a>y<b> = crossed gradients, -round = independent rounding)

### Sources

- https://picsum.photos/id/<n>/96/64 and /64/96 - training images only (958 landscape + 958 portrait crops; the 24 corpus photos were detected and excluded)
- https://leanrada.com/notes/css-only-lqip/ - the scheme the shipped decoder follows (named in the task; not re-fetched)
- No web research was done for this angle; every number comes from local computation with the repo harness (bench/lib/harness.mjs).

## New CSS as a decoder toolbox (`bench/lab/newcss/`)

Surveyed 2024-2026 CSS in the local Chromium 158 (17 probe scripts) and against MDN browser-compat-data 8.1.11 dated 2026-11-26 (Chrome 158, Firefox 161 and Safari 27.2 are current; Safari 27.3 is beta). The shipped decoder can be replaced by a pixel-identical @function version of 625 B raw / 320 B brotli (shipped: 5581 / 511), checked on 1024-2048 random payloads plus the 48-image corpus with 0 differing pixels; with an attr(q type(*)) carrier it is 603 / 306 B at 10 B/img. @function is a macro system with dynamic scope: it can return comma lists of images, partial lists and stop lists, so N layers cost O(1) or O(log N) text (4096 layers from 1052 B by doubling), but recursion is rejected and a var() list cannot be spread into arguments. Two traps were measured. First, any typed <number> boundary (@property, typed param or return, attr(x number), attr(x type(<number>))) rounds to 6 significant digits and <integer> clamps at 2^31-1; only untyped tokens and attr(x type(*)) keep 53 bits. Second, each @function call costs roughly 5-8 µs of style recalc and untyped values are re-evaluated at every use, so a naive compact 8x6 decoder is 7.5x slower than unrolled CSS (23.6 ms vs 3.2 ms per element). A "fast" form with one call per cell is 49x smaller raw (1531 B vs 74520 B) and 5x smaller brotli (347 B vs 1741 B) at equal recalc cost. if(style()) inside a typed @function is a working lookup table up to 1024 entries (about 4.5 B/entry brotli for 24-bit colours, cost linear in entries). Typed attr() reads any attribute, including the img's own width/height, which gives a zero-byte orientation switch worth -0.3 to -0.5 dE on the 9 corpus images whose grid flipped (my estimate: about 4-6%). Build the next decoder on @function, if() and attr(type(*)), which are in Chrome 133-139+ and Safari 27.3 beta; Firefox 161 has typed attr() but neither @function nor if(), so add a flat-colour fallback declaration (837 B raw / 362 B brotli with fallback). Not usable today: mesh/freeform gradients (WebKit prototype behind a flag, Nov 2026), N-ary cross-fade(), inherit() and @mixin (Chromium experimental flag only), gradient easing, and background-blend-mode: plus-lighter.

### Findings

#### Smallest pixel-identical re-implementation of the shipped decoder: 625 B raw / 320 B brotli (was 5581 / 511)

*Status: verified-in-chromium*

Sizes raw / gzip-9 / brotli-11. shipped 5581/652/511. Whitespace and name minification only (no new features) 3887/590/455. Straightforward @function port (fnPlain) 855/402/351. Golfed and still pixel-identical: fnExact 635/362/330, fnExactPow 625/354/320 (shifts passed as log2), fnExactConic 648/366/334 (no image()). Same with an attr carrier (<img q="N">, unsigned, no 2^19 offset): fnExactAttr 613/349/317, fnExactPowAttr 603/340/306 at 10.0 B/img instead of 21.1. All of these render 0 differing pixels against src/css/lqip-decoder.css. Non-exact golf (fnGolf 594/331/298, fnAttr 572/319/289) differs by at most 1/255 on about 30% of pixels with identical harness scores.

**Evidence.** bun /home/user/lquip/bench/lab/newcss/p07-identity.mjs 2048 (2048 payloads covering all 256 base colours at 120x80: 0/19,660,800 px differ for minified, fnPlain, fnExact, fnExactConic, fnExactAttr; the Pow and Portable variants were checked on 1024 payloads, 0/9,830,400). Harness: bun bench/run.mjs lab-newcss-base-<variant> then bun bench/lab/newcss/pixdiff.mjs baseline lab-newcss-base-<variant> gives 0/4,755,456 px over the 48-image corpus for fnExact, fnExactConic, fnExactAttr, fnExactPow, fnPortable, minified and fnPlain. All score dE 13.60, ssim 0.230, psnr 14.43.

**Impact.** Decoder one-time cost falls 8.9x raw and 37% brotli with no change in output. Brotli already hides most of the shipped repetition, so the main gain is raw and parse size plus a structure that scales to bigger grids.

```css
@function --b(--d,--m:4){result:mod(round(down,(var(--lqip) + 524288)/pow(2,var(--d))),var(--m))}@function --a(--a:1){result:rgb(from hsl(0 0 calc(--b(var(--d))*20% + 20%)) r g b/var(--a))}@function --g(--d,--p){result:radial-gradient(50% 75% at var(--p),--a(),--a(.98)10%,--a(.92)20%,--a(.82)30%,--a(.68)40%,--a(.32)60%,--a(.18)70%,--a(.08)80%,--a(.02)90%,#0000)}[style*="--lqip:"]{background:--g(18,16.67% 25%),--g(16,50% 25%),--g(14,83.33% 25%),--g(12,16.67% 75%),--g(10,50% 75%),--g(8,83.33% 75%),image(oklab(calc(--b(6)*.2 + .2) calc(--b(3,8)*.0875 - .35) calc(--b(0,8)*.0875 - .2625)));background-blend-mode:hard-light}
/* attr carrier: replace (var(--lqip) + 524288) with attr(q type(*)) and the selector with [q] */
```

**Caveats.** Identity was sampled (up to 2048 of 2^20 payloads plus the corpus), not exhaustive. --a reads --d from its caller --g through dynamic scope. Recalc per element: shipped 478 µs, fnPlain 443 µs, fnExact 615 µs, fnExactAttr 797 µs (p13-perf.mjs), so the golfed forms are slightly slower than shipped. Needs @function: Chrome 139+, Safari 27.3 beta, not Firefox.

#### Which golf steps break pixel identity

*Status: verified-in-chromium*

Exact (0 px differ): v*20%+20% instead of v/3*60%+20%; hsl(0 0 X) without the % on saturation; oklab coefficients folded to *.0875; #0000 for transparent; alpha written .98 instead of calc(100% - 2%); a single background-blend-mode:hard-light instead of the 7-item list; the base layer as image(C), conic-gradient(C 0 0), linear-gradient(C,C) or linear-gradient(0deg,C 0 0). Not exact: base as background-color (1,487,121 of 7,680,000 px differ, max 1); stops written hsl(0 0 L/A) instead of rgb(from C r g b/A) (103,338 px, max 1); implicit evenly spaced stop positions with an added 50% stop (389 px, max 1).

**Evidence.** bun /home/user/lquip/bench/lab/newcss/p04-bisect.mjs (512 payloads at 150x100, one change at a time against the shipped CSS).

**Impact.** Tells a maintainer which simplifications are free. Accepting ±1/255 saves a further 31 B raw / 22 B brotli (fnGolf versus fnExactPow). lab-carriers-attr20 is in the ±1 class (1,415,309 of 4,755,456 corpus px differ, max 1), not pixel-identical.

```css
/* exact */ background:<layers>,image(oklab(...));background-blend-mode:hard-light
/* ±1 */ background:<layers> oklab(...);background-blend-mode:hard-light
```

**Caveats.** The reasons for the ±1 differences (colour stored as float versus rasterised layer, 8-bit alpha in legacy colours) are my inference; only the pixel counts were measured.

#### @function semantics that matter for decoders

*Status: verified-in-chromium*

(1) A function may return one image, a comma list of images, a list with a trailing comma, a whole background shorthand with layers and colour, or a gradient stop list; all splice correctly into background and background-image. (2) Recursion is rejected: direct or if()-guarded self-calls give an invalid value. (3) Non-recursive nesting worked to depth 1000. (4) Scope is dynamic: a callee sees the element's custom properties plus the arguments and locals of every caller, and a parameter or local shadows an element property of the same name. (5) Defaults work (--m:4), may reference earlier arguments, and --f() with every argument defaulted is valid. (6) An argument containing commas needs {…}; a var() holding a comma list is one argument, and the var(--l)... spread form is not supported, even with the experimental flag. (7) @media and @supports inside a body work; @container style() inside a body did not match. (8) Untyped parameters, locals and results are token macros; typed ones are computed at the boundary. (9) A returns <integer> rounds to nearest (7.6 gives 8). (10) attr() works inside bodies and as an argument.

**Evidence.** /home/user/lquip/bench/lab/newcss/p02-function.cjs, p03-scope.cjs, p05-attrfn.cjs, p08-loops.cjs, p10-misc.cjs (computed-style readbacks).

**Impact.** Functions are the loop and macro construct for decoders. Point 4 allows very terse helpers but caused a real bug in my generator: a parameter named --a silently shadowed the payload word --a inside callees and decoded wrong colours.

```css
@function --b(--s,--w:4){result:mod(round(down,var(--n)/pow(2,var(--s))),var(--w))} /* bits [s,s+log2 w) of the element's --n; call --b(8) or --b(3,8) */
@function --row(--y){result:--c(0,var(--y)),--c(1,var(--y)),--c(2,var(--y))} /* returns 3 layers */
```

**Caveats.** Use a naming convention such as upper-case parameters so they cannot collide with payload properties.

#### Functions generate layers by repetition: 4096 layers from 1052 B, but lists cannot be built from a count

*Status: verified-in-chromium*

Doubling functions (--d1 calls --c twice, --d2 calls --d1 twice, and so on) produced 8, 64, 256, 1024 and 4096 background layers from 411, 617, 762, 904 and 1052 B of CSS, with correct layer counts in computed style. 16384 layers failed (value became none after 7 s). A row function listed once per row gave 48 layers from 399 B. sibling-index(), recursion and if() cannot produce a variable-length list from a number; if() can only choose between pre-written lists of different length.

**Evidence.** node /home/user/lquip/bench/lab/newcss/p08-loops.cjs; if()-selected layer count in p03-scope.cjs.

**Impact.** Decoder text for an N-cell grid is O(log N) or O(sqrt N) instead of O(N times stops).

```css
@function --d1(--i){result:--c(var(--i)),--c(calc(var(--i) + 1))}
@function --d2(--i){result:--d1(var(--i)),--d1(calc(var(--i) + 2))}
@function --d3(--i){result:--d2(var(--i)),--d2(calc(var(--i) + 4))} /* background:--d3(0) gives 8 layers */
```

**Caveats.** Deep macro nesting multiplies call count, which is what costs recalc time; see the performance finding. Layer counts were read from computed style; pixels were not checked for the 1024+ cases.

#### Numeric precision: typed <number> boundaries keep only 6 significant digits

*Status: verified-in-chromium*

Low digits of n recovered with mod(n,1000) after passing n through each boundary. Exact up to 9007199254740991: unregistered custom property, calc() in an unregistered property, untyped @function parameter, local and result, attr(q type(*)). Exact only up to 2147483647 (larger values clamp to that): @property <integer>, parameter <integer>, returns <integer>, attr(q type(<integer>)). Wrong from 1048575 upwards (1048575 becomes 1.04858e+06, 1000001 becomes 1e+06): @property <number>, parameter <number>, returns <number>, attr(q number), attr(q type(<number>)), attr(q px).

**Evidence.** node /home/user/lquip/bench/lab/newcss/p11-typedprec.cjs (14 pathways by 7 magnitudes) and p06-attrprec.cjs. An early fnAttr using attr(q number) decoded payload 1048575 as 1048576 and produced a max channel error of 105 on the corpus; switching to type(*) fixed it.

**Impact.** Payload words must stay untyped until bit fields are extracted. Type only small results (under 10^6) or declare <integer> for 31 bits or fewer. Registering the payload property as <number> to force resolution corrupts any payload above 999,999, which already includes the shipped 20-bit one.

```css
/* safe */ @function --b(--s,--w) returns <number>{result:mod(round(down,attr(q type(*))/var(--s)),var(--w))}
/* corrupts q > 999999 */ mod(round(down,attr(q number)/var(--s)),var(--w))
```

**Caveats.** Chromium 158 behaviour; other engines untested and the cause (value re-serialised at the typed boundary) is inferred.

#### Performance: about 5-8 µs per @function call, and untyped values are re-evaluated at every use

*Status: verified-in-chromium*

CDP RecalcStyleDuration per element, 200 elements, best of 3. 8x6 grid with the 10-stop profile: unrolled 3151 µs; compact with nested helpers 23625 µs (7.5x slower); the same with the cell colour passed through a typed <color> parameter 5373 µs; fast form (bit maths inlined, one or two calls per cell) 2791 µs. 8x6 with a 2-stop profile: 783 / 5354 / 3725 / 921 µs. Sizes raw/brotli at 8x6 10-stop: unrolled 74520/1741, compact 1008/366, fast 1531/347. At 6x4 10-stop: 37209/1017, 833/343, 1122/313. Dividing recalc time by call count gives roughly 5-8 µs per call.

**Evidence.** bun /home/user/lquip/bench/lab/newcss/p14-fast.mjs and p13-perf.mjs. Pixel identity against unrolled on 24 random payloads: compact 0 px; fast 0 px for the 2-stop profile and at most 138 of 589,824 px ±1 for the 10-stop one.

**Impact.** Design rule: minimise calls per cell, inline the bit maths in one body, pass anything reused through a typed parameter, and list cells explicitly in the rule. That gives the smallest brotli size and recalc on par with unrolled CSS.

```css
@function --c(--N,--I){result:radial-gradient(18.75% 25% at calc((mod(var(--I),8) + .5)*100%/8) calc((round(down,var(--I)/8) + .5)*100%/6),oklab(calc(mod(round(down,var(--N)/pow(2,mod(var(--I),5)*10 + 6)),16)/15) calc(mod(round(down,var(--N)/pow(2,mod(var(--I),5)*10 + 3)),8)*.08 - .28) calc(mod(round(down,var(--N)/pow(2,mod(var(--I),5)*10)),8)*.08 - .28)),#0000)}
[a]{background:--c(attr(a type(*)),0),--c(attr(a type(*)),1),/*…*/--c(attr(j type(*)),47)}
```

**Caveats.** Timings are from headless Chromium on a shared 4-CPU machine and should be read as relative. The per-call figure is derived from totals, not measured directly. Paint cost was not measured.

#### if(style()) inside a typed @function is a working lookup table

*Status: verified-in-chromium*

@function --p(--I <number>){result:if(style(--I:0):#e63946;style(--I:1):…;else:…)} returned the correct entry at 4, 16, 64, 256 and 1024 entries. Size for random 24-bit colours: 5807 B raw / 1192 B brotli at 256 entries (22.7 B raw, 4.7 B brotli per entry) and 23494 / 4530 at 1024 (4.4 B brotli per entry). Recalc for 7 lookups per element: 51 µs at 4 entries, 104 at 16, 292 at 64, 1044 at 256, 2455 at 1024. A two-level form (range test, then equality) costs 418 µs at 256 and 1178 at 1024 for about 10% more bytes. Equality style(--x:3) compares tokens, so it only matches a computed value when the operand is typed; range and = comparisons (style(--x >= 2), style(mod(var(--x),4) = 3), style(--x > --y), and/or) evaluate numerically on untyped values. if() also works inside calc() and can return gradients or whole layer lists.

**Evidence.** bun /home/user/lquip/bench/lab/newcss/p15-lut.mjs (value check per size), p02-function.cjs, p03-scope.cjs, p10-misc.cjs.

**Impact.** Makes vector-quantised codebooks possible in pure CSS: a k-bit index selects an arbitrary colour, stop list or parameter set for about 4.5 B per entry of shared stylesheet.

```css
@function --p(--I <number>){result:if(style(--I:0):#e63946;style(--I:1):#f1faee;style(--I:2):#a8dadc;else:#1d3557)}
/* use: image(--p(mod(round(down,var(--n)/4),4))) */
```

**Caveats.** Lookup cost is linear in entries, so keep tables at 64 entries or fewer per lookup, or use two levels. A paused-@keyframes table driven by animation-delay:calc(attr(q type(<integer>))*-1s) also worked up to 64 entries but returned wrong entries at 256 and 1024 with my 4-decimal keyframe percentages, and gives one lookup per keyframes block. if() is in Chrome 137+ and Safari 27.3 beta, not Firefox.

#### Typed attr(): what works as a carrier

*Status: verified-in-chromium*

attr(q type(*)) substitutes raw tokens exactly and works in any property, in @function bodies and as an argument. attr() reads any attribute name: q, title, and the img's own width and height. type(<color>) needs the leading # (0af falls back, #0af parses). type(<color>+), type(<number>+) and type(<number>#) parse lists, but a list cannot be indexed or spread into function arguments. A type(*) list of hex colours is directly usable as a gradient stop list. Channels of an attribute colour are usable in relative-colour maths: rgb(from attr(q type(<color>)) r r r), and calc(mod(g,16)*17) extracts a nibble, but only inside a colour function. Units work (attr(q %), attr(q deg)), as does scientific notation (1e5); 0xff does not. A url() inside a type(*) value is blocked (computed none). A fallback works: attr(b type(*), none). style(--x: attr(q type(<integer>))) and style(attr(w type(<number>)) > 5) work inside if().

**Evidence.** /home/user/lquip/bench/lab/newcss/p02-function.cjs, p05-attrfn.cjs, p06-attrprec.cjs, p09-pixels.cjs, p10-misc.cjs, p16-orient.cjs.

**Impact.** Per-image cost for the 20-bit payload drops from 21.1 B to 10.0 B as the harness counts it (q="697011"). Hex colours can be consumed with no bit maths when the value is only needed as a colour.

```css
[q]{--n:attr(q type(*))} /* exact 53-bit */
background:image(rgb(from attr(c type(<color>)) r r r))
```

**Caveats.** Typed attr() is in Chrome 133+, Firefox 155+ and Safari 27.3 beta. Never use attr(x number) or type(<number>) for payloads above 999,999.

#### Zero-byte side information: grid orientation from the img's own width and height attributes

*Status: verified-in-chromium*

if(style(attr(width type(<number>)) < attr(height type(<number>))):3;else:4) lets one decoder lay cells out 3x4 for portrait images and 4x3 otherwise with no payload cost. Harness, cone-blob demo: 4x3 fixed dE 9.28 / ssim 0.350, auto 9.19 / 0.356; 6x4 fixed 7.97 / 0.483, auto 7.91 / 0.487. On the 9 images whose grid flipped: 4x3 dE 8.11 to 7.63 and ssim 0.368 to 0.397; 6x4 dE 7.07 to 6.76 and ssim 0.503 to 0.521. Decoder cost: +145 B raw and +50 to 59 B brotli.

**Evidence.** bun bench/run.mjs lab-newcss-fngrid-{4x3,4x3-auto,6x4,6x4-auto}; subset computed from bench/out/*/results.json; attribute readback in /home/user/lquip/bench/lab/newcss/p16-orient.cjs.

**Impact.** A free add-on for any grid method of about -0.3 to -0.5 dE on portrait images. The aspect ratio itself (calc(attr(width…)/attr(height…))) is available too, for round blobs or cell-count choices.

```css
[a]{--W:if(style(attr(width type(<number>)) < attr(height type(<number>))):3;else:4);--H:calc(12/var(--W))}
```

**Caveats.** Requires width and height attributes on the img (the harness emits them and most sites do); without them the else branch is used. The encoder must make the same decision.

#### Rendering primitives from new CSS: what exists in Chromium 158

*Status: verified-in-chromium*

image(<color>) renders as a layer, accepts position and size, and is pixel-identical to linear-gradient(c,c) as the base layer. -webkit-cross-fade(A,B,p) accepts gradients and image(), takes its weight from calc(var()), and nests: a 3-way nest of red, green and blue gave 85/85/85, and two opposed ramps gave flat 127-128. Its weight clamps to 0..1 (150% computes to 1, -50% to 0), so there is no extrapolation. Gradient interpolation spaces change the midpoint of black to white: default sRGB 128, in oklab 99, in srgb-linear 188; a colour hint at 20% gave 189. background-blend-mode does not accept plus-lighter; mix-blend-mode:plus-lighter on child elements does (three children summed to 68/68/68). mask-composite:intersect with two gradient masks works. progress(v,0,3) works for dequantisation. Not supported: gradient easing keywords or steps(), mesh-gradient(), freeform-gradient(), element(), paint(), color-mix() with more than two colours, calc-mix(), color-layers().

**Evidence.** node /home/user/lquip/bench/lab/newcss/p09-pixels.cjs (screenshot pixel reads), p10-misc.cjs, p01-supports.cjs.

**Impact.** image() is the cheapest hard-cell or base layer. cross-fade is the one way to get a true weighted sum of gradients on a bare img background without blend-mode clipping. Additive compositing needs child elements.

```css
background-image:-webkit-cross-fade(linear-gradient(90deg,var(--x0),var(--x1)),linear-gradient(var(--y0),var(--y1)),50%) /* f = .5 g(x) + .5 h(y) */
```

**Caveats.** cross-fade is -webkit- prefixed in Chrome, unprefixed dual-image in Safari, absent in Firefox. image(<color>): Chrome 150 per its Intent to Ship; Firefox reported to ship in 152; no WebKit signal found.

#### sibling-index() and sibling-count()

*Status: verified-in-chromium*

sibling-index() resolves in real properties (width:calc(sibling-index()*10px) gave 30px for a third child) and as a typed function argument, but stays unresolved text in an unregistered custom property. Child cells with no per-child data work: #t b{background:hsl(0 0% calc(mod(round(down,var(--n)/pow(4,sibling-index() - 1)),4)*33.33%))} decoded three cells from the parent's --n to 255, 170 and 85. It cannot generate background layers.

**Evidence.** /home/user/lquip/bench/lab/newcss/p02-function.cjs and p09-pixels.cjs.

**Impact.** Only relevant to wrapper-and-children carriers (true additive splats or a blurred child grid). For a bare img, functions already give layers without markup.

```css
#t b{flex:1;background:hsl(0 0% calc(mod(round(down,var(--n)/pow(4,sibling-index() - 1)),4)*33.33%))}
```

**Caveats.** Children cost markup bytes per cell. Support: Chrome 138, Firefox 154, Safari 26.2.

#### Progressive enhancement is one extra declaration

*Status: verified-in-chromium*

Putting a plain-calc flat-colour background declaration before the function-based one costs 837 B raw / 362 B brotli in total and stays pixel-identical to shipped in Chromium. When the second declaration is made unparseable (--g( replaced by an unknown function), the element shows the flat Oklab base colour instead.

**Evidence.** fnPortable in /home/user/lquip/bench/lab/newcss/decoders.mjs; p07-identity.mjs (0/9,830,400 px against shipped; the simulated no-function variant differs everywhere, as expected); harness method lab-newcss-base-fnPortable.

**Impact.** One stylesheet can serve engines without @function with a dominant-colour placeholder, with no @supports block and no second full decoder.

```css
[style*="--lqip:"]{background:oklab(calc(mod(round(down,(var(--lqip) + 524288)/64),4)*.2 + .2) calc(mod(round(down,(var(--lqip) + 524288)/8),8)*.0875 - .35) calc(mod((var(--lqip) + 524288),8)*.0875 - .2625));background:--g(262144,16.67% 25%),/*…*/conic-gradient(oklab(…) 0 0);background-blend-mode:hard-light}
```

**Caveats.** That an engine without @function drops the second declaration at parse time is reasoned from CSS error handling and only simulated here; it was not run in Firefox.

#### Feature table: what each feature enables, whether verified locally, and browser support

*Status: verified-in-chromium*

Support is Chrome / Firefox / Safari from MDN BCD 8.1.11 (2026-11-26); Safari 27.3 is beta. BUILD ON: @function (macros, loops by repetition, bit extraction; verified) 139 / no / 27.3. if() with style(), media(), supports() (lookup tables, branches; verified) 137 / no / 27.3; range syntax 142 / no / 27.3. Typed attr() (carrier, free width/height; verified) 133 / 155 / 27.3. round, mod, rem 125 / 118 / 15.4; pow, sqrt, hypot, log, exp 120 / 118 / 15.4; sin, atan2 111 / 108 / 15.4; abs, sign 138 / 118 / 15.4 (all verified). Relative colour syntax (alpha variants, channel maths; verified) 122 / 128 / 16.4-18. color-mix() with two colours (verified) 111 / 113 / 16.2. Gradient interpolation colour space and hue method (verified) 111 / 127 / 16.2. Colour hints and double-position stops (verified) are long-standing. USEFUL IN PLACES: @property (typed memoisation, style() equality, but 6-digit numbers; verified) 85 / 128 / 16.4. image(<color>) (verified) Chrome 150, Firefox 152 per the intent thread, WebKit unknown. -webkit-cross-fade (weighted sum of images; verified) 17 prefixed / no / 10. sibling-index() and sibling-count() (child cells; verified) 138 / 154 / 26.2. progress() (verified) 138 / 155 / 26. mask-composite and mask-mode (verified; masks the loaded image too on a bare img) 120 / 53 / 15.4. backdrop-filter (wrapper designs) 76 / 103 / 18. Nesting (a few bytes) 120 / 117 / 17.2. NOT USABLE YET: @mixin and @apply, Chrome 141 behind a flag only (parses and applies with @result under the experimental flag in 158). inherit(): works only with the experimental flag here; BCD lists Safari 27.3 only. N-ary unprefixed cross-fade(): experimental flag only (25/25/50% of red, green, blue gave 64/64/128). mesh-gradient() and freeform-gradient(): absent; WebKit prototype behind CSSMeshGradientsEnabled and draft freeform text as of Nov 2026. Gradient easing, element() (Firefox -moz- only), paint() (needs JS), argument spread, recursion. IRRELEVANT TO LQIP: calc-size(), interpolate-size, field-sizing, anchor positioning, view transitions, scroll timelines, @scope, :has(), @starting-style, contrast-color(), light-dark(), random() (one value per element; 156 / 161 / 26.2), shape(), corner-shape and border-shape (clip one element, no use for img backgrounds). @container style() queries, including ranges, only match descendants; if(style()) is the self-query.

**Evidence.** Local: node /home/user/lquip/bench/lab/newcss/p01-supports.cjs (about 100 CSS.supports and CSSOM checks) plus the computed-value and pixel probes p02, p03, p09, p10, p17, p17b. Support numbers: bun /home/user/lquip/bench/lab/newcss/bcd-query.mjs <data.json> on @mdn/browser-compat-data 8.1.11; release status from bcd-releases.mjs.

**Impact.** Scopes the next decoder: every load-bearing feature is in Chrome 133-142 or later and in the Safari 27.3 beta. Firefox 161 lacks @function and if() (tracking bug 1950366 is NEW and unassigned) and needs the fallback declaration.

**Caveats.** Version numbers are from BCD and the cited threads, not tested in Firefox or Safari. BCD has no entry for image() or for @container style() range syntax. The irrelevance judgements are reasoned.

#### What the experimental flag shows is coming

*Status: verified-in-chromium*

With --enable-experimental-web-platform-features the same Chromium 158 parses @mixin as CSSMixinRule and applies it with @mixin --m(--c){@result{…}} and @apply --m(…); resolves inherit(--q,5) in real properties (z-index 42 from a parent value of 41); and accepts unprefixed N-ary cross-fade(A 25%, B 25%, C 50%) with calc(var()) weights. Still absent with the flag: mesh and freeform gradients, gradient easing, background-blend-mode:plus-lighter, argument spread, calc-mix(), color-mix() with three or more colours, element().

**Evidence.** node /home/user/lquip/bench/lab/newcss/p17-experimental.cjs and p17b-experimental.cjs.

**Impact.** N-ary cross-fade() would give a one-function weighted sum of K basis gradients; mixins would let one call emit several declarations. Neither can be relied on today.

**Caveats.** Flag-gated behaviour can change or be dropped. One pixel read in p17b (#x) was taken outside the viewport and should be ignored; the N-ary result itself is confirmed by #u (64/64/128).

#### Mesh and freeform gradients are still at prototype stage

*Status: from-source-only*

CSSWG issue 7648 is open with a Needs Edits label. Draft freeform-gradient() text exists in a pull request, with a syntax tweak proposed on 2026-11-13. WebKit has an experimental mesh-gradient() behind the CSSMeshGradientsEnabled flag in tip-of-tree, reported 2026-11-13. The rendering model (thin-plate spline, biharmonic or harmonic) and behaviour outside the mesh are undecided. Chromium 158 supports neither function, with or without the experimental flag.

**Evidence.** https://github.com/w3c/csswg-drafts/issues/7648 (fetched 2026-11-30; summary of visible comments); absence checked locally with CSS.supports in p01-supports.cjs and p17-experimental.cjs.

**Impact.** A freeform gradient would be close to an ideal LQIP primitive (N colour points in one function), but no shipping browser has it, so nothing should be built on it this round.

**Caveats.** The issue summary came from a fetched page with 84 collapsed comments, so some 2025 discussion may be missing.

### Candidate methods proposed

#### Drop-in @function decoder for the existing 20-bit payload (fnExactPow, fnPortable, attr variant)

Same payload, same pixels. A --b(shift, modulus) bit-extract function reads --lqip through dynamic scope; an --a(alpha) helper builds rgb(from hsl(grey) r g b/alpha); --g(shift, position) returns one radial-gradient; the rule lists six --g() calls plus image(oklab(…)) as the base, with a single background-blend-mode:hard-light. Optional: a flat-colour fallback declaration for engines without @function; an attr(q type(*)) carrier with a [q] selector. CSS is in /home/user/lquip/bench/lab/newcss/decoders.mjs.

- Per-image bytes: 21.1 B (style="--lqip:N") unchanged, or 10.0 B with q="N"
- Expected quality: Identical to baseline: dE 13.60, ssim 0.230, psnr 14.43, with 0 differing pixels on the corpus and on 1024-2048 random payloads. Decoder 625 B raw / 320 B brotli (603 / 306 with attr; 837 / 362 with fallback) against 5581 / 511.
- Risks: Firefox 161 has no @function and gets only the flat colour; Safari support is the 27.3 beta. image(<color>) support in WebKit is unknown, so use the conic-gradient(c 0 0) variant (648 / 334) for safety. Recalc is about 30% higher than shipped (615 vs 478 µs per element).

#### Fast-form generic grid decoder: packed attr words, one @function call per cell

Carrier: bare attributes a, b, c… each holding one decimal word of up to 53 bits, read with attr(x type(*)), never the number or type(<number>) forms. Layout: 10 bits per cell (4 L, 3 a, 3 b in Oklab), 5 cells per word, slot N is the base colour. Decode: --c(--N,--I) inlines three mod(round(down,N/pow(2,mod(I,5)*10+s)),m) fields and computes the cell position from the index. Render: one radial-gradient per cell (2-stop cone, R = 1.5 cells, alpha-over) above image(base), with colours least-squares solved against that compositing model. Optional zero-byte orientation switch from attr(width) and attr(height). Code: /home/user/lquip/bench/lab/newcss/fngrid.mjs and gridgen.mjs (fast()). The renderer, quantiser and codec are swappable for the better ones from the other labs.

- Per-image bytes: 4x3: 53.1 B (130 bits); 6x4: 99.4 B (250 bits)
- Expected quality: Measured: 4x3 dE 9.28 / ssim 0.350 (auto-orientation 9.19 / 0.356), decoder 757 B raw / 244 B brotli (auto 902 / 294). 6x4 dE 7.97 / 0.483 (auto 7.91 / 0.487), decoder 1045 / 264 (auto 1190 / 323). Oracles are 8.42 (4x3) and 7.15 (6x4). The gap is mostly my coarse uniform 10-bit quantiser (a and b step 0.08) and the cone kernel; lab-carriers-blob4x3 reaches 8.62 at the same bytes with a 1289 / 363 decoder.
- Risks: The demo quantiser is naive. Alpha-over blobs need the encoder-side solve. Typed attr() needs Chrome 133, Firefox 155 or Safari 27.3 beta, and @function excludes Firefox. Bare attribute names should become data-* in production, which adds 5 B per word.

#### Zero-byte orientation switch as an add-on to any grid method

The decoder derives the grid orientation from the img's own attributes: --W:if(style(attr(width type(<number>)) < attr(height type(<number>))):H;else:W) and --H:calc(N/var(--W)), with positions and sizes written in terms of var(--W) and var(--H). The encoder flips the grid for portrait sources. The aspect ratio is also available as calc(attr(width type(<number>))/attr(height type(<number>))).

- Per-image bytes: 0 extra
- Expected quality: Measured on the 9 corpus images whose grid flipped: dE 8.11 to 7.63 and ssim 0.368 to 0.397 at 12 cells; dE 7.07 to 6.76 and ssim 0.503 to 0.521 at 24 cells. Corpus-wide: -0.09 and -0.06 dE. Decoder cost +145 B raw, +50 to 59 B brotli.
- Risks: Needs width and height attributes on the img. Encoder and decoder must agree on the tie-break for square images. Needs if() and typed attr().

#### if()-codebook decoder (vector-quantised palettes or parameter sets)

Payload fields index trained codebooks stored once in the stylesheet as @function --p(--I <number>){result:if(style(--I:0):…;…;else:…)}. Candidate uses: a 64- or 256-entry base-colour palette replacing the uniform 2/3/3-bit Oklab grid; per-cell chroma or luma-delta codebooks; codebook entries that are whole stop lists or blob parameter sets, since if() can return any tokens. Use the two-level form above about 64 entries.

- Per-image bytes: Same as the host method: bits are reallocated, not added
- Expected quality: Not measured end to end. The mechanism is verified up to 1024 entries at about 4.5 B per entry brotli (256 colours: 1192 B). My expectation is that a trained 8-bit colour codebook beats the uniform 2/3/3 grid on base-colour error; the codec lab's numbers should decide whether that is worth about 1.2 KB of decoder.
- Risks: Lookup cost is linear in entries (about 150 µs per lookup at 256, 60 µs two-level), so many lookups per image add up. Decoder size grows with the codebook. Needs if() (not Firefox). Equality matching requires a typed operand.

#### cross-fade additive synthesis (weighted sum of gradients on a bare img)

Nested -webkit-cross-fade(A, -webkit-cross-fade(B, C, 50%), 33.3%) computes a weighted mean of gradient images with weights fixed in the decoder (calc(var()) weights also work). Model: f(x,y) = sum of w_k times G_k, where each G_k is a multi-stop linear-gradient, for example a separable g(x) + h(y), or diagonal cosine gradients since cos(x)cos(y) = half of cos(x+y) plus cos(x-y). Stop colours come from attributes, possibly as raw hex lists via attr(type(*)).

- Per-image bytes: Depends on stop count; a 3+3-stop separable version is about 6 colours, roughly 40-55 B
- Expected quality: Not measured by me; lab-carriers-cross33 (dE 9.82 at 52 B) appears to be this family. The primitive itself is verified: exact weighted sums, with no blend-mode clipping. A separable additive model cannot represent diagonal structure, so I expect it to trail a same-byte grid unless diagonal terms are added.
- Risks: Weights clamp to 0..1 and must sum to 1, so each term's amplitude is limited by its weight and contrast falls with the number of terms. Firefox has no cross-fade at all. The N-ary unprefixed form exists only behind Chromium's experimental flag.

### Files

- /home/user/lquip/bench/lab/newcss/decoders.mjs - every baseline decoder variant (minified, fnPlain, fnSafe, fnGolf, fnExact, fnExactConic, fnExactPow, fnPortable and the attr variants)
- /home/user/lquip/bench/lab/newcss/ident.mjs - pixel-identity checker: renders N payloads with a reference and candidate CSS in one Chromium and counts differing pixels
- /home/user/lquip/bench/lab/newcss/pixdiff.mjs - compares bench/out/<idA>/renders with <idB> pixel by pixel
- /home/user/lquip/bench/lab/newcss/p07-identity.mjs - identity and raw/gzip/brotli size table for all baseline decoder variants
- /home/user/lquip/bench/lab/newcss/p04-bisect.mjs - which single golf steps break pixel identity
- /home/user/lquip/bench/lab/newcss/gridgen.mjs - generic packed W x H grid decoder generators: unrolled(), compact(), fast(), plus pack()
- /home/user/lquip/bench/lab/newcss/fngrid.mjs - end-to-end demo method builder (packed attr words, LS-solved cone blobs, optional orientation switch)
- /home/user/lquip/bench/lab/newcss/p12-scaling.mjs - decoder size versus grid size, unrolled against compact, with identity check
- /home/user/lquip/bench/lab/newcss/p14-fast.mjs - raw / brotli / recalc µs trade-off for unrolled, compact, compact+hoist and fast
- /home/user/lquip/bench/lab/newcss/p13-perf.mjs - style-recalc timing of the baseline decoder variants and grid decoders
- /home/user/lquip/bench/lab/newcss/p15-lut.mjs - lookup-table cost: if() chain, two-level if(), paused @keyframes
- /home/user/lquip/bench/lab/newcss/p11-typedprec.cjs - precision through typed boundaries (14 pathways by 7 magnitudes)
- /home/user/lquip/bench/lab/newcss/p06-attrprec.cjs - precision of the attr() forms
- /home/user/lquip/bench/lab/newcss/p01-supports.cjs - feature-support sweep in the local Chromium
- /home/user/lquip/bench/lab/newcss/p02-function.cjs - computed-value semantics of @function, if(), attr(), sibling-index() and math functions
- /home/user/lquip/bench/lab/newcss/p03-scope.cjs - dynamic scope, defaults, list and stop-list returns, style() equality versus range
- /home/user/lquip/bench/lab/newcss/p05-attrfn.cjs - attr() inside @function bodies and arguments
- /home/user/lquip/bench/lab/newcss/p08-loops.cjs - layer generation by doubling and its limits
- /home/user/lquip/bench/lab/newcss/p09-pixels.cjs - pixel reads for image(), cross-fade, gradient colour spaces, lookup tables, plus-lighter, sibling-index cells
- /home/user/lquip/bench/lab/newcss/p10-misc.cjs - argument spread, cross-fade clamping, rounding and random() checks
- /home/user/lquip/bench/lab/newcss/p16-orient.cjs - orientation and aspect ratio from the img's width/height attributes
- /home/user/lquip/bench/lab/newcss/p17-experimental.cjs and p17b-experimental.cjs - what the experimental flag unlocks (@mixin, inherit(), N-ary cross-fade)
- /home/user/lquip/bench/lab/newcss/bcd-query.mjs, bcd-detail.mjs, bcd-releases.mjs - browser-support table from a downloaded @mdn/browser-compat-data data.json
- /home/user/lquip/bench/lab/newcss/lib.cjs - shared Playwright helper for the .cjs probes
- /home/user/lquip/bench/methods/lab-newcss-base-{minified,fnPlain,fnSafe,fnGolf,fnExact,fnExactConic,fnExactPow,fnPortable,fnAttr,fnExactAttr}.mjs - harness methods for the baseline decoder variants
- /home/user/lquip/bench/methods/lab-newcss-fngrid-{4x3,4x3-auto,6x4,6x4-auto}.mjs - harness methods for the packed-grid demo

### Sources

- https://unpkg.com/@mdn/browser-compat-data/data.json (version 8.1.11, timestamp 2026-11-26; queried locally with bcd-query.mjs)
- https://github.com/w3c/csswg-drafts/issues/7648
- https://groups.google.com/a/chromium.org/g/blink-dev/c/gbIWh0i2vOo
- https://bugzilla.mozilla.org/show_bug.cgi?id=1950366
- https://caniuse.com/mdn-css_at-rules_function
- https://developer.chrome.com/blog/if-article

## Wildcards (`bench/lab/wildcards/`)

The standout wildcard is "font as decoder": a constant COLRv0 colour font (hand-built with a 180-line TTF writer, embedded as a data: URL in the decoder stylesheet) maps each printable ASCII character to a small patch of solid colour cells; a wrapper's ::before lays the payload string out as a grid via content:attr() and blurs it. This carries 6.49 bits per byte with zero CSS arithmetic (decimal integers carry 3.32), and making each character a learned 3x2..6x4-cell vector-quantised patch (90-entry codebook, trained on the 700 held-out picsum thumbnails) makes it bit-efficient too. Measured in the harness in Chromium 158 it beats every other method in the table at every size: 8.1 B -> dE 9.68; 10.0 B -> 9.11; 16.6 B -> 7.95 (ssim 0.513); 28.1 B -> 6.81 (ssim 0.623); 55.7 B -> 5.78 (ssim 0.747); 105.8 B -> 4.79 (ssim 0.844, better than the 197-byte WebP data-URI reference at 5.07/0.767). The best non-font method at 18.5 B scores 9.13 and at 82 B scores 6.48, so this is roughly 2-3x more byte-efficient; baseline is 13.60 at 21.1 B. The costs are real: it needs a wrapper element (picture/div) with container-type:inline-size rather than a bare img, the stylesheet grows to 7.8-28 KB raw (3.4-13.8 KB brotli) because of the base64 font, and at blur sigma 0.5 cell the high-N variants look like a soft mosaic (sigma 0.8 variants score the same and look smoother). For bare img I verified one new carrier: 20 bits hidden in the fractional digits of the img's own height attribute (height="512.0523841", read with attr(height type(*))), which decodes exactly on all 48 images at 8 marginal bytes and, with the priorart lab's analysis-by-synthesis encoder, gives dE 10.66 on the shipped decoder. Other verified primitives: width/height/src are readable with typed attr(); paused keyframes work as lookup tables (4096 entries, custom-ident names as dictionary keys); inset box-shadow paints under a loaded img; backdrop-filter mirrors edges. Killed with evidence: colour-hint "horizon" gradients, radial 2-3 colour models, per-cell (non-VQ) font palettes versus block VQ, codebook refinement through the blur model, list-item markers on img, color:transparent on colour glyphs.

### Findings

#### Font as decoder: text rendered in a constant COLRv0 font is a 6.49 bit/byte carrier needing no CSS arithmetic

*Status: verified-in-chromium*

A hand-built TrueType+COLRv0/CPAL font (90 glyphs for the attribute-safe printable ASCII set, i.e. 0x21-0x7E minus " & < >) passes Chromium's font sanitizer as a data: URL and renders content:attr(x) text as exact solid colour cells: 48/48 sampled cells matched the palette within 1/255 on both div::before and picture::before. With line-break:anywhere + white-space:pre-wrap and width:(W+.5) advances, the string wraps at exactly W glyphs per row. The 1-cell-per-char font is 2736 B (3648 B base64). Each payload byte carries log2(90)=6.49 bits versus 3.32 for a decimal digit and 2.4-3.55 for hex colours.

**Evidence.** /home/user/lquip/bench/lab/wildcards/p02-font.mjs (output: 'font bytes 2736 ... matching cells 48 / 48', screenshot out-p02.png); font writer /home/user/lquip/bench/lab/wildcards/font.mjs

**Impact.** Doubles payload density and removes all bit-unpacking CSS; it is the basis of every survivor below. Uses only old CSS (attr() in content, @font-face, filter) plus cqw units, so it should be cross-browser, but that is untested outside Chromium 158.

```css
@font-face{font-family:q;src:url(data:font/ttf;base64,<FONT>)}
[l]{container-type:inline-size;overflow:hidden;--w:6}
[l]::before{content:attr(l);position:absolute;inset:0;width:calc((var(--w) + .5)*1em);font:calc(100cqw/var(--w))/1 q;white-space:pre-wrap;line-break:anywhere;filter:blur(.5em) url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><filter id="a" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="255"/></feComponentTransfer></filter></svg>#a')}
```

**Caveats.** Needs a wrapper element with a pseudo-element (not a bare img). Font glyph design: base glyphs are empty COLR bases whose layers reference shared rectangle glyphs with a 24-unit bleed right/down so later glyphs overpaint seams. First-paint timing of a data: URL font was not measured.

#### Block-VQ glyphs: one character = a learned patch of cells, the new byte/fidelity frontier

*Status: verified-in-chromium*

Making each of the 90 characters a bw x bh block of cells from a k-means codebook (Oklab, trained on 700 picsum 96x64 thumbnails that are not in the corpus), encoded by iterated conditional modes directly on the dE metric, gives these harness scores in Chromium (dE / ssim / psnr @ bytes per image): 6x4 blocks ~4 chars 9.68/0.356/16.57 @ 8.1 B; 4x4 ~6 chars 9.11/0.389/17.05 @ 10.0 B; 6x4 ~9 chars 8.42/0.470/17.57 @ 13.2 B; 3x3 ~12 chars 7.95/0.513/17.96 @ 16.6 B; 4x3 sigma .8 7.74/0.507/17.99 @ 18.2 B; 3x2 ~24 chars 6.81/0.623/18.91 @ 28.1 B; 3x2 ~48 chars 5.78/0.747/19.95 @ 55.7 B; 3x2 ~96 chars 4.79/0.844/21.06 @ 105.8 B; 3x3 sigma .8 ~96 chars 4.80/0.825/20.92 @ 100.8 B. Reference rows from the same table: baseline 13.60/0.230 @ 21.1 B; best sibling at 18.5 B 9.13/0.340; at 54.3 B 7.55/0.574; at 82 B 6.48/0.618; at 100.7 B 6.31/0.684; WebP data-URI 161 B 7.37/0.511, 197 B 5.07/0.767, 253 B 4.22/0.857.

**Evidence.** bun bench/run.mjs lab-wildcards-fontvq-* (results in /home/user/lquip/bench/out/lab-wildcards-fontvq-*/results.json); numerical model in /home/user/lquip/bench/lab/wildcards/sym.mjs predicted every one within 0.06 dE (e02-a.out, e02-small.out)

**Impact.** About 2-3x fewer bytes than any other CSS-only method at equal dE, and SSIM far above grid methods at equal bytes. At ~100 B it beats a 197 B WebP data URI on all four metrics except dEBlur.

```css
<picture s="?UBQMNqRe8=oNH;=pNH2=pN2;"><img src=photo.jpg width=768 height=512></picture>
/* 3x2 blocks: 1em = block height (2 cells), advance 1.5em, blur .5 cell = .25em */
[s]{--w:5}[s]::before{content:attr(s)}
:is([s],...)::before{position:absolute;inset:0;width:calc((var(--w) + .5)*1.5em);font:calc(100cqw/var(--w)/1.5)/1 q;white-space:pre-wrap;line-break:anywhere;filter:blur(.25em) url(<alpha-key svg>#a)}
```

**Caveats.** Decoder stylesheet is large: 7.8-12.9 KB raw / 3.4-5.3 KB brotli for 2x2..3x3 blocks, 15.8-28 KB raw / 8-13.8 KB brotli for 4x3..6x4 blocks (COLRv0 costs 4 B per layer plus 4 B per palette entry; no palette sharing or WOFF2 was attempted). One codebook per (block shape, target size) was trained, so each size is a separate font. The attribute NAME selects chars-per-row (17 one-letter names in the prototype). Encoder takes 0.1-0.4 s per image. At sigma .5 cell the n48/n96 renders look like a soft mosaic rather than a smooth blur.

#### Block VQ beats per-cell palettes at equal characters; gains saturate around 3x2-3x3 cells

*Status: verified-by-computation*

Model dE at ~12 chars: 1x1 8.62, 2x1 8.18, 2x2 8.21, 3x3 7.95, 4x4 (sigma .8) 7.96. At ~24 chars: 1x1 7.53, 2x2 7.01, 3x2 6.80, 3x3 6.97, 4x3 (sigma .8) 6.91, 4x4 (sigma .8) 6.94. At ~48: 2x2 5.91, 3x2 5.74 (51.7 chars). At ~96: 2x2 4.83, 3x2 4.73 (101.8 chars), 3x3 sigma .8 4.78. Harness confirms 1x1: 8.68 @ 16.6 B and 7.52 @ 28.6 B versus 3x3/3x2: 7.95 and 6.81.

**Evidence.** /home/user/lquip/bench/lab/wildcards/e02-blockvq.mjs, outputs e02-a.out and e02-small.out; harness runs lab-wildcards-font-12/-24 and lab-wildcards-fontvq-*

**Impact.** Worth 0.6-0.7 dE at equal bytes over the naive one-colour-per-char design. Blur sigma .8 instead of .5 cell costs at most 0.2 dE (sometimes nothing) and removes most of the mosaic look.

**Caveats.** Character counts differ slightly between shapes because of grid rounding, so compare rows by chars, not by nominal N.

#### Edge handling for blurred text: SVG alpha-key renormalises, backdrop-filter mirrors; both match analytic models

*Status: verified-in-chromium*

filter:blur(s) followed by a constant SVG feFuncA slope=255 filter matches 'box cell convolved with Gaussian, renormalised at edges' within 0.02-0.03 of full scale. A sibling ::after with backdrop-filter:blur() matches a mirrored-edge model within 0.024 and needs no SVG at all. The mirror variant scored dE 6.81 / ssim 0.623 @ 28.1 B, the same as the alpha-key variant.

**Evidence.** /home/user/lquip/bench/lab/wildcards/p03-blurmodel.mjs (printed max errors); harness run lab-wildcards-fontvq-3x2-n24-mirror

**Impact.** Lets the encoder search against a JS model instead of screenshots (model versus harness dE differ by at most 0.06), and gives a variant whose only url() is the font.

```css
::after{content:"";position:absolute;inset:0;backdrop-filter:blur(calc(100cqw/var(--w)*S/bw))}
```

**Caveats.** em units inside ::after refer to its own font-size; use cqw there. backdrop-filter adds a second pseudo-element and, in production, needs z-index ordering under the img.

#### Works as a real placeholder inside picture, at any width and DPR

*Status: verified-in-chromium*

With <picture s="25 chars"><img></picture> and the ::before at z-index:-1 inside isolation:isolate, the placeholder was visible while the image request was held (mean abs diff to source 28.4/255) and fully covered after load (0.85/255). The same payload rendered at 97, 333.3, 777 px wide and at DPR 1, 1.5, 2 gives the same picture (mean abs diff 0.44-0.93/255 at 48x32, 2.31 for the 97 px case).

**Evidence.** /home/user/lquip/bench/lab/wildcards/p06-production.mjs (out-p06-before.png, out-p06-after.png), /home/user/lquip/bench/lab/wildcards/p07-robust.mjs

**Impact.** Shows the wrapping grid is not fragile to fractional font sizes and that the img covers the text layer.

```css
picture[s]{display:block;position:relative;container-type:inline-size;overflow:hidden;isolation:isolate}
picture[s]::before{content:attr(s) / "";z-index:-1;user-select:none;...}
```

**Caveats.** The wrapper must be block-level (inline-size containment collapses shrink-to-fit wrappers). Cells are square and the encoder adds rows to cover the height, so only cqw is needed.

#### color:transparent hides COLR glyphs

*Status: verified-in-chromium*

Setting color:#0000 on the text made the colour glyphs disappear entirely (mean abs diff to source went from 28.4 to 152.6), because the text colour's alpha multiplies colour-glyph paint.

**Evidence.** first run of /home/user/lquip/bench/lab/wildcards/p06-production.mjs with color:#0000, then without

**Impact.** The obvious trick for hiding fallback-font garbage text cannot be used; set an opaque color explicitly. Conversely, a color alpha transition would be a free fade-out (not tested).

**Caveats.** If the font is blocked, the raw ASCII payload would show in a fallback font.

#### Payload in the fractional digits of the img's own height attribute (bare img, 8 marginal bytes)

*Status: verified-in-chromium*

height="512.0523841" read with attr(height type(*)) keeps full precision: 6/6 probe values exact (including height=12000.987654), and the shipped decoder driven this way reproduces the baseline's scores on all 48 images (dE 13.60). With the priorart lab's analysis-by-synthesis encoder the same carrier scores dE 10.66 / ssim 0.285. Marginal cost is '.' + 7 digits = 8 bytes instead of 21 for style="--lqip:N". Using type(<number>) instead truncates to 6 significant digits and fails.

**Evidence.** /home/user/lquip/bench/lab/wildcards/p05b-heightfrac.cjs; bun bench/run.mjs lab-wildcards-hfrac and lab-wildcards-hfrac-abs

**Impact.** Saves 13 bytes per image for the shipped format with no extra attribute; the cheapest bare-img option found (8 B -> dE 10.66).

```css
[height*="."]{--lqip:calc(round(mod(attr(height type(*)),1)*10000000) - 524288)}
```

**Caveats.** The harness reports 20 B because it counts the whole height attribute. HTML conformance requires integer width/height, although parsers accept decimals; aspect ratio shifts by under 0.1%. Any tool that normalises dimensions would strip the payload.

#### Existing markup is readable: width, height, numeric src, src substrings

*Status: verified-in-chromium*

attr(width type(<number>)) and attr(height ...) give the aspect ratio for free (a portrait flag computed with min/round worked). attr(src type(<number>)) returns the number when the whole URL is numeric (src="-123456" gave -123456, usable in calc). attr(src type(*)) on photo.jpg or photo.jpg#123 only yields the raw token run, which no grammar accepts because of the '.'. [src*="_a3"] selectors work but need a position tag per digit.

**Evidence.** /home/user/lquip/bench/lab/wildcards/p01-markup.cjs

**Impact.** Free aspect-awareness for any decoder (0 bytes). Filename carriers are practical only for all-numeric extensionless URLs, or cost about 3 chars per 5 bits with tagged substrings, so they were not built into a method.

```css
--portrait:calc(1 - min(1,round(down,attr(width type(<number>))/attr(height type(<number>)))))
```

#### Paused keyframes are a working lookup-table decoder on bare img

*Status: verified-in-chromium*

animation:<name> Ns step-end paused with animation-delay:calc(index*-1s) selects a keyframe that can set background-image directly or several unregistered custom properties consumed by a normal background declaration. A registered <number> property with linear timing gives piecewise-linear interpolation. animation-name:attr(l type(<custom-ident>)) is a dictionary lookup by string key. A 4096-entry table works, but the last index read 4094 instead of 4095.

**Evidence.** /home/user/lquip/bench/lab/wildcards/p04-anim.cjs (computed-style output for all cases)

**Impact.** A decoder primitive for palettes or codebooks without if() chains. No fidelity gain was shown: the codec lab's residual-VQ test (bench/lab/codec/e08.out: RVQ 20 bit 10.03-10.23 versus scalar 10.21) found whole-image VQ no better than scalar PCA at 20-32 bits.

```css
@keyframes t{0%{--p:#123;--q:10%}12.5%{--p:#456;--q:20%}...}
img{animation:t 8s step-end paused;animation-delay:calc(attr(l type(<number>))*-1s);background:linear-gradient(90deg,var(--p) var(--q),#fff)}
```

**Caveats.** Add half a step to the delay to avoid the boundary off-by-one. It occupies the element's animation property.

#### Encoder-in-the-loop on the shipped 20-bit format is worth 2.94 dE (sibling measurement)

*Status: from-source-only*

The shipped decoder with an analysis-by-synthesis encoder (all 256 base colours, coordinate descent over the six cells against an offline renderer model) scores dE 10.66 / ssim 0.285 / psnr 15.83 versus 13.60 / 0.230 / 14.43 for the shipped encoder, at the same 21 bytes and identical decoder CSS.

**Evidence.** bench/methods/lab-priorart-abs-rada20.mjs and its row in bun bench/compare.mjs (written by the priorart agent). I reused that encoder in lab-wildcards-hfrac-abs and got the same 10.66 through a different carrier, but did not write an independent model or exhaustive search.

**Impact.** A zero-cost upgrade for existing users; it still leaves the shipped format behind even a 10-byte font payload (9.11).

**Caveats.** Not checked whether a global search over all 2^20 payloads would improve on coordinate descent.

#### Payload-is-CSS gradient models: hint and radial variants lose to simply adding a stop

*Status: verified-by-computation*

Numerical 32 px model (12-bit hex colours, LS-fitted, best of 12-24 angles): lin2 11.29 (~19 B), lin2 + colour hint 10.67 (~23 B), lin3 10.10 (~24 B), lin3 with free middle-stop position 9.72 (~27 B), lin4 9.73 (~29 B), radial at X Y with 2 colours 10.99 (~26 B), 3 colours 10.46 (~31 B). The model agrees with the carriers lab's Chromium numbers (11.40, 10.19, 9.82).

**Evidence.** /home/user/lquip/bench/lab/wildcards/e03-zoo.mjs

**Impact.** The 'horizon line' and 'vignette/centre subject' ideas are dead per byte. A free stop position saves about 2 bytes versus lin4, which is not worth a prototype given the font results.

**Caveats.** Not rendered in Chromium; radial centres searched on a 20% grid only.

#### Small paint facts on bare img

*Status: verified-in-chromium*

Inset box-shadow (including blurred) paints over the img background and is completely hidden by loaded image content (loaded: pure red at edge and centre; blank: blue/green bands visible). display:list-item on img generates no marker (0 marker pixels).

**Evidence.** /home/user/lquip/bench/lab/wildcards/p05-misc.cjs

**Impact.** Inset shadows are available as extra Gaussian-edged layers on a bare img, but only as edge bands or frames, so no byte advantage over radial gradients was pursued. Markers cannot host text on img.

**Caveats.** No method was built on inset shadows.

#### Codebook refinement through the blur model gave nothing

*Status: verified-by-computation*

One generalised-Lloyd iteration (ICM-encode 400 training images, move each codeword sub-cell along the L2 residual gradient with 0.7 damping) changed corpus model dE from 6.800 to 6.801 for the 3x2/24-char codebook.

**Evidence.** /home/user/lquip/bench/lab/wildcards/e04-refine.mjs, e04.out

**Impact.** Plain k-means on cell means is already adequate; remaining headroom is more likely in training data volume or entropy-aware design than in this refinement.

**Caveats.** Only one iteration completed before I stopped the job; other step sizes were not tried.

#### Generalisation check: Kodak images, which the codebooks never saw anything like, do as well as picsum

*Status: verified-by-computation*

fontvq-3x2-n24: Kodak 6.40, picsum 7.22 (unquantised 6x4 grid oracle: 6.78 and 7.52). fontvq-3x3-n12: Kodak 7.31, picsum 8.60. fontvq-3x2-n96: Kodak 4.50, picsum 5.08.

**Evidence.** per-image dE split from bench/out/lab-wildcards-fontvq-*/results.json

**Impact.** The gain is not an artefact of training on picsum and testing partly on picsum.

**Caveats.** Corpus is 48 photographs; no illustrations, screenshots or transparent images were tested.

#### Ideas rejected by reasoning only (not run)

*Status: reasoned-only*

(a) Two-byte UTF-8 alphabets: 1920 code points per 2 bytes is 5.45 bits/byte, below ASCII's 6.49, and the font would be ~20x larger. (b) Text without a custom font (ASCII-art coverage, Unicode block elements): block elements cost 3 bytes per 3 bits and coverage depends on the system font. (c) Outer box-shadow or drop-shadow blob lists: about 15 bytes per blob as raw CSS, source-over only. (d) Named colours as a carrier: at most ~7 bits in 3+ bytes. (e) Position-tagged src substrings: about 1.7 bits per char. (f) Per-cell luma chars plus zero-advance chroma tint glyphs with contrast(2) to undo the alpha average: superseded by joint block VQ. (g) Transform coding through the font (alpha-stacked full-image basis glyphs plus contrast(), or an SVG filter doing feTile/feComposite arithmetic as a linear decoder): the codec lab's 128-bit PCA oracle is 6.5 dE, about what block VQ already measures at 28 B, so the engineering is not justified. (h) Saliency-placed or rotated grids and 3D-transform stretching: not tested.

**Evidence.** byte arithmetic and comparison with measured rows; no probes

**Impact.** Saves prototype time; (g) is the only one that could conceivably beat block VQ and would need GSUB or SVG-filter work.

**Caveats.** None of these were executed.

### Candidate methods proposed

#### fontvq mid-size (lab-wildcards-fontvq-3x2-n24, and -3x3-n24-s08 for a smoother look)

Carrier: one attribute on the wrapper (picture or div), ~24 printable ASCII chars; the attribute name encodes chars-per-row (e.g. s = 5). Each char indexes a 90-entry codebook of 3x2-cell colour patches baked into a constant COLRv0 font (data: URL). Decode: none in CSS; ::before{content:attr(s)} at font-size calc(100cqw/var(--w)/1.5), line-height 1, line-break:anywhere, width (W+.5)*1.5em. Render: hard cells from glyph layers, filter:blur(.25em) plus constant SVG alpha-key (or ::after backdrop-filter for a no-SVG variant). Encoder: k-means init then ICM on mean Oklab dE at 32 px against the analytic blur model (bench/lab/wildcards/fontvq.mjs, sym.mjs).

- Per-image bytes: 28.1 mean (max 29) measured; 28.6 for the 3x3 sigma .8 variant
- Expected quality: Measured: dE 6.81, ssim 0.623, psnr 18.91, dEBlur 4.88 (3x3 sigma .8: 6.91 / 0.599 / 18.74 / 4.92). Better than the unquantised 6x4 grid oracle (7.15) because the patches carry sub-cell detail.
- Risks: Wrapper plus container-type:inline-size required; stylesheet 9.9 KB raw / 4.0 KB brotli; untested outside Chromium 158; font first-paint timing unmeasured; raw payload text would show if the font is blocked.

#### fontvq tiny (lab-wildcards-fontvq-4x4-n6-s08, -6x4-n4-s08, -3x3-n12)

Same mechanism with larger patches per char: 4x4-cell patches at ~6 chars, 6x4 at ~4 chars, 3x3 at ~12 chars; blur .8 cell for the first two, .5 for the third.

- Per-image bytes: 8.1 (6x4, ~4 chars), 10.0 (4x4, ~6 chars), 16.6 (3x3, ~12 chars) measured
- Expected quality: Measured: 8.1 B -> dE 9.68 / ssim 0.356; 10.0 B -> 9.11 / 0.389; 16.6 B -> 7.95 / 0.513. For comparison baseline is 13.60 / 0.230 at 21.1 B and the 3x2 unquantised grid oracle is 9.97.
- Risks: Fonts for 4x4 and 6x4 patches are large (19.9-28 KB raw CSS, 10.6-13.8 KB brotli); palette quantisation, layer merging or a WOFF2 file fetched as a shared decoder asset should shrink this but none was tried. Training set is thin for 6x4 (2800-6300 vectors for 90 codewords).

#### fontvq large (lab-wildcards-fontvq-3x3-n96-s08, -3x2-n96, -3x2-n48)

Same mechanism at ~48 and ~96 chars with 3x2 or 3x3 patches; sigma .8 cell recommended for appearance.

- Per-image bytes: 55.7 (3x2 n48), 100.8 (3x3 n96 sigma .8), 105.8 (3x2 n96) measured
- Expected quality: Measured: 55.7 B -> dE 5.78 / ssim 0.747; 100.8 B -> 4.80 / 0.825 / dEBlur 3.58; 105.8 B -> 4.79 / 0.844. Close to the 12x8 unquantised oracle (4.61) and ahead of the 197 B WebP data-URI reference (5.07 / 0.767).
- Risks: At sigma .5 the result reads as a blurred mosaic; the dE-optimising encoder favours sharp blocks. An encoder objective that includes dEBlur, or sigma near 1 cell, should be evaluated by eye before shipping.

#### height-fraction carrier for the shipped decoder (lab-wildcards-hfrac-abs)

Bare img. Payload n = lqip + 524288 written as seven fractional digits of the existing height attribute: height="512.0523841". Decode: [height*="."]{--lqip:calc(round(mod(attr(height type(*)),1)*10000000) - 524288)} then the unmodified shipped decoder rules with the selector changed to [height*="."]. Encoder: the priorart lab's analysis-by-synthesis search.

- Per-image bytes: 8 marginal bytes ('.' + 7 digits); the harness shows 20 because it counts the whole attribute
- Expected quality: Measured dE 10.66 / ssim 0.285 / psnr 15.83 (identical to lab-priorart-abs-rada20, since the pixels are the same).
- Risks: Non-conforming HTML (width/height should be integers); HTML minifiers, CMSs or frameworks that rewrite dimensions will drop it; requires typed attr() (Chromium only today); type(<number>) must not be used because it truncates to 6 significant digits.

#### Unbuilt: font carrier with transform coding

Two routes, neither prototyped. (1) Each char paints one or two quantised coefficient values as tiny grey cells; a constant SVG filter crops each cell, expands it with feTile, multiplies by a basis image and sums with feComposite arithmetic. (2) A GSUB calt feature makes glyphs position-dependent so char k draws basis k at its quantised amplitude, stacked with fixed alpha and expanded with contrast().

- Per-image bytes: Estimated 16-24 for 77-128 bits
- Expected quality: Unmeasured. The codec lab's PCA oracles suggest about 7.3 at 80 bits and 6.5 at 128 bits, which is roughly what block VQ already measures at 28 B (6.81), so the expected gain is small.
- Risks: 8-bit filter intermediates and clamping, feImage/data-URL restrictions inside filter documents, hand-written GSUB tables, very large fonts. I would not prioritise it.

### Files

- /home/user/lquip/bench/lab/wildcards/font.mjs - dependency-free TrueType + COLRv0/CPAL writer and the 90-char attribute-safe alphabet
- /home/user/lquip/bench/lab/wildcards/fontvq.mjs - font-as-decoder method factory (font from codebook, decoder CSS, ICM encoder, key/mirror edge variants)
- /home/user/lquip/bench/lab/wildcards/sym.mjs - block grid, block k-means, ICM symbol coder on the dE metric
- /home/user/lquip/bench/lab/wildcards/sandbox.mjs - 32 px targets, Oklab helpers, analytic blur basis (renorm and mirror edges)
- /home/user/lquip/bench/lab/wildcards/gen.mjs - writes bench/methods/lab-wildcards-fontvq-*.mjs from shape:N:sigma:book:edge specs
- /home/user/lquip/bench/lab/wildcards/fontcell.mjs + palette-90.json - the earlier 1-char-per-cell version used by lab-wildcards-font-12/-24
- /home/user/lquip/bench/lab/wildcards/book-*.json - trained 90-entry codebooks per block shape, size and sigma (methods load these at import)
- /home/user/lquip/bench/lab/wildcards/e02-blockvq.mjs with e02-a.out and e02-small.out - codebook training and shape/size/sigma sweep (model dE)
- /home/user/lquip/bench/lab/wildcards/e01-fontnum.mjs - first numerical estimate of the per-cell palette carrier
- /home/user/lquip/bench/lab/wildcards/e03-zoo.mjs - payload-is-CSS gradient model comparison (hint, free stop, radial)
- /home/user/lquip/bench/lab/wildcards/e04-refine.mjs with e04.out - codebook refinement through the blur model (no gain)
- /home/user/lquip/bench/lab/wildcards/p01-markup.cjs - typed attr() on width/height/src/alt and src substring selectors
- /home/user/lquip/bench/lab/wildcards/p02-font.mjs - COLR font accepted and rendered as exact cells (div and picture)
- /home/user/lquip/bench/lab/wildcards/p03-blurmodel.mjs - blur transfer function versus renorm and mirror models
- /home/user/lquip/bench/lab/wildcards/p04-anim.cjs - paused-keyframe lookup tables and custom-ident dictionary
- /home/user/lquip/bench/lab/wildcards/p05-misc.cjs and p05b-heightfrac.cjs - inset shadow, list-item marker, height-fraction precision
- /home/user/lquip/bench/lab/wildcards/p06-production.mjs - picture wrapper with a delayed image: placeholder before, covered after
- /home/user/lquip/bench/lab/wildcards/p07-robust.mjs - same payload at odd widths and DPRs
- /home/user/lquip/bench/methods/lab-wildcards-fontvq-{6x4-n4-s08,4x4-n6-s08,6x4-n8-s08,3x3-n12,4x3-n12-s08,3x2-n24,3x2-n24-mirror,3x3-n24-s08,2x2-n48,3x2-n48,3x3-n48-s08,3x2-n96,3x3-n96-s08}.mjs - measured font methods
- /home/user/lquip/bench/methods/lab-wildcards-font-12.mjs and lab-wildcards-font-24.mjs - per-cell palette font methods
- /home/user/lquip/bench/methods/lab-wildcards-hfrac.mjs and lab-wildcards-hfrac-abs.mjs - height-fraction carrier on the shipped decoder

### Sources

- https://leanrada.com/notes/css-only-lqip/
- https://simonwillison.net/2025/Apr/3/minimal-css-only-blurry-image-placeholders/
- https://dev.to/frzi/image-placeholders-in-pure-css-or-defying-gods-with-math-and-color-3a5d
- https://image.hexdocs.pm/lqip_css.html
- https://www.drupal.org/i/3523781
- Two web searches for colour-font or glyph-based image placeholders returned no prior art for the font-as-decoder idea (absence of results, not proof of novelty)
