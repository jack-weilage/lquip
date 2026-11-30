// Probe: does oklab(from oklab(L 0 0) l calc(A + s*(l - O)) b) work inside an @function result with typed params,
// is `l` a 0..1 number, and is an out-of-range origin L clamped before `l` is read?
import { chromium } from "playwright";
const html = `<style>
@function --t(--n, --s <number>: calc(var(--n)*.1), --o <number>: .5){result:linear-gradient(oklab(from oklab(var(--n) 0 0) l calc(.02 + var(--s)*(l - var(--o))) calc(-.03 + var(--s)*2*(l - var(--o)))) 0 0)}
div{width:20px;height:20px}
</style>
<div id=a style="background:--t(.7)"></div>
<div id=b style="background:linear-gradient(oklab(.7 calc(.02 + .07*(.7 - .5)) calc(-.03 + .07*2*(.7 - .5))) 0 0)"></div>
<div id=c style="background:--t(1.4)"></div>
<div id=d style="background:linear-gradient(oklab(1 calc(.02 + .14*(1 - .5)) calc(-.03 + .14*2*(1 - .5))) 0 0)"></div>
<div id=e style="background:linear-gradient(oklab(1 calc(.02 + .14*(1.4 - .5)) calc(-.03 + .14*2*(1.4 - .5))) 0 0)"></div>`;
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent(html);
for (const id of "abcde") {
	const png = await p.locator(`#${id}`).screenshot();
	const sharp = (await import("sharp")).default;
	const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
	console.log(id, data[0], data[1], data[2], await p.evaluate((i) => getComputedStyle(document.getElementById(i)).backgroundImage.slice(0, 90), id));
}
await b.close();
