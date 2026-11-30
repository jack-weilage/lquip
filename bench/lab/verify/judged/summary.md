| method | needs | B/img | wire B | dE corpus | dE holdout | css br | recalc µs | round1-first-high | round1-first-low | round1-opus-high | round1-opus-low | round2-opus-large | round2-opus-small | round3-opus-all |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Shipped decoder and encoder `baseline` | bare img | 21.1 | 5.2 | 13.60 | 16.23 | 511 | 533 | - | 1.1 | - | 1.2 | - | - | - |
| Shipped format, new encoder `lab-enc20-cast` | bare img | 21.4 | 4.6 | 10.89 | 13.72 | 511 | 533 | - | 1.8 | - | 2.2 | - | - | - |
| Crossed gradients, 6 digits `lab-tclow-sep-d6` | bare img | 10.0 | 4.7 | 9.92 | 12.83 | 608 | 215 | - | 3.0 | - | 3.2 | - | - | - |
| Transform codec, 8 digits `lab-tclow-dct-d8` | bare img | 12.0 | 6.3 | 9.34 | 12.04 | 767 | 429 | - | 3.9 | - | 4.0 | - | - | - |
| Transform codec, 10 digits `lab-tclow-dct-d10` | bare img | 14.0 | 7.5 | 8.86 | 11.48 | 894 | 504 | - | 4.2 | - | 4.0 | - | - | - |
| Transform codec, variable length `lab-critic-prog-p16-l15-f19` | bare img | 14.2 | 7.7 | 8.48 | 10.63 | 1332 | 1028 | - | 4.4 | - | 3.8 | - | - | - |
| Transform codec, 16 digits `lab-tclow-dct-d16` | bare img | 20.0 | 10.3 | 8.05 | 10.39 | 1290 | 1357 | - | 4.8 | - | 4.8 | - | 3.2 | 2.8 |
| 16 digits + chroma-from-luma `lab-chroma-d16-cfl-mix` | bare img | 20.0 | 10.2 | 8.06 | 10.45 | 1321 | 1157 | - | - | - | - | - | - | - |
| 16 digits + chroma-from-luma, chroma-weighted `lab-chroma-d16-cfl-w12` | bare img | 20.0 | 10.4 | 8.13 | 10.64 | 1307 | - | - | - | - | - | - | 3.2 | - |
| 16 digits, colour-first allocation `lab-colour-d16-w24` | bare img | 20.0 | 10.4 | 8.58 | 11.20 | 1280 | - | - | - | - | - | - | 3.5 | - |
| 2 numbers, 103 bits (filter) `lab-tchigh-s103-n10x7` | bare img | 35.9 | 18.1 | 6.85 | 8.79 | 2094 | 1614 | 4.5 | - | 3.0 | - | - | 4.8 | 4.3 |
| 3 numbers, 149 bits (filter) `lab-tchigh-s149-n12x8` | bare img | 51.0 | 25.0 | 6.28 | 8.03 | 2719 | 2694 | 4.7 | - | 4.0 | - | 4.0 | - | - |
| 3 numbers, 149 bits (gradients) `lab-tchigh-s149-n12x8-blobs` | bare img | 51.0 | 25.2 | 6.29 | 8.10 | 2644 | 4345 | 4.2 | - | 3.2 | - | - | - | - |
| 4 numbers, 199 bits (filter) `lab-tchigh-f199-n12x8` | bare img | 71.8 | 32.4 | 5.91 | 7.56 | 3140 | - | 4.8 | - | 3.8 | - | - | - | - |
| 5 numbers, 265 bits (filter) `lab-tchigh-f265-n12x8` | bare img | 92.7 | 41.3 | 5.60 | 7.18 | 3502 | 3488 | 4.8 | - | 4.2 | - | 5.2 | - | - |
| Plain node grid, 170 bits (filter) `lab-tchigh-pcm170-n10x7-q4` | bare img | 63.6 | 28.8 | 6.56 | 8.14 | 914 | 922 | 3.7 | - | 3.5 | - | - | - | - |
| 96 bits, colour-first (gradients) `lab-colour-s96-n6x5-blobs` | bare img | 34.0 | 17.2 | 7.76 | 10.21 | 1606 | - | - | - | - | - | - | - | 5.3 |
| 103 bits, colour-first (filter) `lab-chromahi-s103-n10x7-p4x3-w16` | bare img | 36.0 | 18.4 | 7.18 | 9.31 | 2146 | - | - | - | - | - | - | 6.0 | - |
| 103 bits, colour-first (gradients) `lab-colour-s103-blobs-w16` | bare img | 36.0 | 18.2 | 7.35 | 9.63 | 1884 | 2203 | - | - | - | - | - | 6.0 | 6.2 |
| 129 bits, colour-first (gradients) `lab-colour-s129-blobs` | bare img | 45.0 | 22.7 | 7.11 | 9.30 | 2145 | - | - | - | - | - | - | - | 6.8 |
| 149 bits, colour-first (filter) `lab-chromahi-s149-n12x8-p4x3-w16` | bare img | 51.0 | 24.7 | 6.47 | 8.40 | 2741 | 3220 | - | - | - | - | 5.2 | - | - |
| 149 bits, colour-first (gradients) `lab-colour-s149-blobs-w16` | bare img | 51.0 | 25.1 | 6.64 | 8.63 | 2513 | 3049 | - | - | - | - | 5.5 | - | 7.2 |
| 149 bits, strongly colour-first (gradients) `lab-colour-s149-blobs-w40` | bare img | 51.0 | 25.0 | 7.01 | 9.15 | 2484 | - | - | - | - | - | 4.5 | - | - |
| 149 bits, strongly colour-first (filter) `lab-colour-s149-cells-w40` | bare img | 51.0 | 24.8 | 6.95 | 9.04 | 2600 | - | - | - | - | - | 4.2 | - | - |
| 199 bits, colour-first (gradients) `lab-colour-f199-blobs` | bare img | 71.8 | 32.3 | 6.41 | 8.41 | 2983 | - | - | - | - | - | - | - | 7.7 |
| 265 bits, colour-first (gradients) `lab-colour-f265-blobs-w24` | bare img | 92.8 | 41.3 | 6.03 | 7.95 | 3453 | - | - | - | - | - | - | - | 8.4 |
| 265 bits, colour-first (filter) `lab-chromahi-f265-n12x8-p4x3-w16` | bare img | 92.8 | 41.9 | 5.61 | 7.24 | 3733 | - | - | - | - | - | 6.0 | - | - |
| 265 bits, strongly colour-first (filter) `lab-chromahi-f265-n12x8-p5x4-w24` | bare img | 92.8 | 41.8 | 5.74 | 7.46 | 3776 | - | - | - | - | - | 7.8 | - | 7.7 |
| 4x3 colour grid, 12-bit colours `lab-carriers-blob4x3` | bare img | 53.3 | 26.0 | 8.62 | 11.41 | 363 | 838 | - | - | - | - | - | 6.5 | 4.7 |
| 4x3 colour grid, 10-bit colours `lab-newcss-fngrid-4x3` | bare img | 53.1 | 23.7 | 9.28 | 11.97 | 244 | 639 | - | - | - | - | - | 3.2 | - |
| 6x4 colour grid, 10-bit colours `lab-newcss-fngrid-6x4` | bare img | 99.4 | 43.3 | 7.97 | 10.31 | 264 | 740 | - | - | - | - | 1.5 | - | - |
| Luma grid 4x3 + one colour `lab-priorart-lumagrid-4x3-attr` | bare img | 18.5 | 9.7 | 9.13 | 11.68 | 473 | 318 | - | 3.6 | - | 3.5 | - | - | - |
| Luma grid 5x4 + one colour `lab-priorart-lumagrid-5x4-51b` | bare img | 27.4 | 10.1 | 8.93 | 11.09 | 545 | - | 2.2 | - | 1.8 | - | - | - | - |
| Luma grid 6x4 + one colour `lab-priorart-lumagrid-6x4-84b` | bare img | 42.8 | 16.5 | 7.99 | 10.25 | 610 | - | 1.8 | - | 1.5 | - | - | - | - |
| Luma grid 8x6 + 2x2 colour `lab-priorart-lumagrid-8x6-180b` | bare img | 82.0 | 32.9 | 6.48 | 8.39 | 2524 | 4647 | 4.8 | - | 4.5 | - | - | - | - |
| Luma grid 12x8 + 2x2 colour `lab-priorart-lumagrid-12x8-227b` | bare img | 100.7 | 40.1 | 6.31 | 7.72 | 4381 | - | 3.2 | - | 2.5 | - | - | - | - |
| Font decoder, 6 characters `lab-font2-n6` | wrapper | 9.4 | 7.0 | 9.29 | 11.60 | 1923 | - | - | 5.4 | - | 6.0 | - | - | - |
| Font decoder, 12 characters `lab-font2-n12` | wrapper | 13.8 | 11.0 | 8.19 | 10.22 | 1923 | - | - | 6.2 | - | 8.0 | - | - | - |
| Font decoder, about 18 characters `lab-font2-n14` | wrapper | 19.1 | 15.8 | 7.46 | 9.40 | 1923 | 8 | - | 7.0 | - | 8.2 | - | 6.8 | - |
| Font decoder, 24 characters `lab-font2-n24` | wrapper | 28.1 | 23.7 | 6.65 | 8.47 | 1923 | 8 | 5.9 | - | 7.2 | - | - | 8.0 | 3.8 |
| Font decoder, 48 characters `lab-font2-n48` | wrapper | 55.7 | 46.0 | 5.50 | 6.80 | 1923 | - | 5.3 | - | 6.5 | - | 6.0 | - | - |
| Font decoder, 96 characters `lab-font2-n96` | wrapper | 105.8 | 82.6 | 4.49 | 5.49 | 1923 | 7 | 4.7 | - | 5.8 | - | 4.2 | - | - |
| 16 px WebP data URI (reference) `lab-priorart-ref-datauri-webp-16` | bare img | 197.1 | 79.1 | 5.07 | 6.23 | - | 44 | 6.6 | - | 8.0 | - | 7.2 | - | - |
| Unquantised 4x3 colour grid (not CSS) `oracle-grid-4x3` | - | 0.0 | - | 8.42 | 11.45 | - | - | - | 7.2 | - | 6.5 | - | 5.5 | 4.2 |
| Unquantised 8x6 colour grid (not CSS) `oracle-grid-8x6` | - | 0.0 | - | 5.82 | 7.89 | - | - | 8.2 | - | 7.5 | - | 6.8 | - | - |
