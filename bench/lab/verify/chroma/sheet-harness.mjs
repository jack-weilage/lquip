// Contact sheet from the harness's Chromium renders: source | methods..., for the N most colourful images of a set.
//   bun sheet-harness.mjs out.png corpus|holdout N [skip] id id ...
import { contactSheet } from "../../../lib/harness.mjs";
import { loadSet } from "./common.mjs";
const [out, corpus, n, skip, ...ids] = process.argv.slice(2);
const images = await loadSet(corpus);
const sat = (img) => { const P = img.w16 * img.h16; let s = 0; for (let p = 0; p < P; p++) s += Math.hypot(img.lab16[P + p], img.lab16[2 * P + p]); return s / P; };
const names = [...images].sort((a, b) => sat(b) - sat(a)).slice(Number(skip), Number(skip) + Number(n)).map((i) => i.name);
console.log(names.join(" "));
await contactSheet(ids, { filter: names, tile: 224, output: out, corpus });
