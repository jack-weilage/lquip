# LQIP bench

An evaluation harness for CSS-only LQIP experiments. It renders each candidate's decoder CSS in real Chromium (via the pre-installed Playwright), screenshots the placeholder for every corpus image, and scores it against the source.

## Running

```bash
bun bench/run.mjs <method-id>                       # full corpus, writes bench/out/<id>/results.json + renders
bun bench/run.mjs <method-id> --images kodim23,p-wide-1 --per-image --sheet   # quick subset + contact sheet
bun bench/compare.mjs                               # table of every method with full-corpus results
bun bench/compare.mjs --sheet baseline,my-method --images kodim03,kodim23    # side-by-side sheet
```

`bench/out/` is git-ignored. Contact sheets are PNGs: column one is the source, then one column per method.

## Writing a method

Create `bench/methods/<id>.mjs`:

```js
export const id = "my-method";
export const description = "one line";
export const bits = 32; // information bits per image (optional, for the report)
export const element = "img"; // "img" (default) or "div". Pseudo-elements do not exist on <img>.
export const css = `[style*="--lqip:"]{ ... }`; // the decoder stylesheet: a one-time cost
export async function encode(imagePath, { sharp, name }) {
	return { style: "--lqip:12345" }; // and/or { attrs: {"data-l": "…"}, inner: "<i></i>" }
}
```

Per-image cost is the byte length of the serialised attributes (`style="--lqip:12345"`) plus any `inner` markup. `inner` is only rendered for `element = "div"`. The decoder CSS is measured raw, gzipped and brotli-compressed.

Rules for a method to count as CSS-only: no JavaScript on the client, no `url()` to image data that is generated per image (a constant `url()` inside the decoder stylesheet, e.g. an SVG filter, is allowed but must be called out), and everything image-specific must travel in the element's own attributes or `inner` markup.

## Metrics

Placeholders are rendered at 384px on the longest side and compared with the source:

| metric   | meaning                                                                              | better |
| -------- | ------------------------------------------------------------------------------------ | ------ |
| `dE`     | mean Oklab ΔE×100 at 32px on the longest side (≈2 is a just-noticeable difference)   | lower  |
| `ssim`   | luma SSIM at 32px                                                                    | higher |
| `psnr`   | sRGB PSNR in dB at 64px                                                              | higher |
| `dEBlur` | mean Oklab ΔE×100 at 64px against the source blurred with σ = 3% of the longest side | lower  |

`oracle-*` methods are not CSS. They bypass the browser to show what an unquantised W×H colour grid (bicubic upscale) or a pure Gaussian blur would score, as calibration for how much headroom a given resolution has.

## Corpus

`bench/images/corpus/` holds 48 photographs at ≤512px: the 24-image Kodak suite (`kodim01`–`kodim24`, 18 landscape and 6 portrait) and 24 images from Lorem Picsum (`p-land-*`, `p-portrait-*`, `p-square-*`, `p-wide-*`).
