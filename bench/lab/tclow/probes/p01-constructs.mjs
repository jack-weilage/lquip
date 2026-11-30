// Probe 1: which decoder constructs work in Chromium (typed default params as "computed-once locals",
// dynamic scope into callees, attr(type(*)) as an argument, typed-return helper functions).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
const page = await browser.newPage();
const css = `
@function --row(--y, --q1 <number>, --R0 <number>: calc(var(--c0) + var(--c1)*var(--q1)), --R1 <number>: calc(var(--c2)*2)){
  result: linear-gradient(90deg, oklab(calc(var(--R0) + var(--R1)*.1) 0 0) 25%, oklab(calc(var(--R0) - var(--R1)*.1) 0 0) 75%) 0 var(--y)/100% 50% no-repeat
}
@function --d(--n, --i0 <number>: mod(round(down,var(--n)/1),8), --c0 <number>: calc(.1 + var(--i0)*.05),
  --i1 <number>: mod(round(down,var(--n)/8),4), --c1 <number>: calc(-.2 + var(--i1)*(.1 + var(--i1)*.01)),
  --i2 <number>: mod(round(down,var(--n)/9007199254740),1000), --c2 <number>: calc(var(--i2)/1000)){
  result: --row(0%, 1), --row(100%, -1)
}
#a{background:--d(attr(l type(*)))}
@function --q(--s, --m, --a, --b, --i <number>: mod(round(down,var(--n)/var(--s)),var(--m))) returns <number> {result: calc(var(--a) + var(--i)*var(--b))}
#b{--n:attr(l type(*)); --c0: --q(1,8,.1,.05); --c1:--q(8,4,-.2,.1); --t: calc(var(--c0) + var(--c1)); background: oklab(var(--t) 0 0)}
#c{--n:attr(l type(*)); --x <number>: 5; background: oklab(calc(mod(round(down,var(--n)/9007199254740),1000)/1000) 0 0)}
`;
await page.setContent(`<style>${css}</style><img id=a l="9007199254740991" width=30 height=20><img id=b l="13"><img id=c l="9007199254740991">`);
for (const id of ["a", "b", "c"]) {
	console.log(id, await page.evaluate((id) => { const s = getComputedStyle(document.getElementById(id)); return [s.backgroundImage, s.backgroundColor, s.getPropertyValue("--c0"), s.getPropertyValue("--c1"), s.getPropertyValue("--t")].join(" | "); }, id));
}
await browser.close();
