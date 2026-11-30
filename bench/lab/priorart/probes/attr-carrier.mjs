// Probe: (1) does a 48/53-bit integer survive attr(x type(*)) -> custom property -> mod()/round() decode?
// (2) can the decoder learn the aspect ratio for free from <img width height> via typed attr()?
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
const page = await browser.newPage();
const V = 0x1A1B2C3D4E5F6An; // 53 bits
const gif = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
await page.setContent(`<!doctype html><style>
@property --k0{syntax:"<integer>";inherits:false;initial-value:-1}
@property --k1{syntax:"<integer>";inherits:false;initial-value:-1}
@property --k2{syntax:"<integer>";inherits:false;initial-value:-1}
@property --k3{syntax:"<integer>";inherits:false;initial-value:-1}
@property --rot{syntax:"<integer>";inherits:false;initial-value:-1}
@property --rot2{syntax:"<integer>";inherits:false;initial-value:-1}
[a]{--a:attr(a type(*));--k0:mod(var(--a),16384);--k1:mod(round(down,var(--a)/${2 ** 14}),16384);--k2:mod(round(down,var(--a)/${2 ** 28}),16384);--k3:mod(round(down,var(--a)/${2 ** 42}),16384)}
img{--w:attr(width type(<number>),3);--h:attr(height type(<number>),2);
  --rot:clamp(0,sign(var(--h) - var(--w)),1);
  --rot2:if(style(--h > --w): 1; else: 0)}
</style>
<img id=x a="${V}" src="${gif}" width="400" height="600">
<img id=y a="${V}" src="${gif}" width="600" height="400">
<img id=z a=${V} src="${gif}">`);
const read = (id) => page.evaluate((id) => { const cs = getComputedStyle(document.getElementById(id)); return { k: [3,2,1,0].map((i) => cs.getPropertyValue("--k" + i)).join(","), rot: cs.getPropertyValue("--rot"), rot2: cs.getPropertyValue("--rot2") }; }, id);
console.log("expected 14-bit chunks:", [42n, 28n, 14n, 0n].map((sh) => ((V >> sh) & 16383n).toString()).join(","));
for (const id of ["x", "y", "z"]) console.log(id, await read(id));
await browser.close();
