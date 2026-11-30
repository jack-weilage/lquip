// Probe: token-level carriers in Chromium. (1) 48-bit integer in an unregistered custom property decoded
// straight into colours; (2) attr(x type(*)) raw substitution of a colour list into a gradient;
// (3) var() colour list into a gradient; (4) @function destructuring of a comma list; (5) hex colour via attr.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const sharp = require("/home/user/lquip/node_modules/sharp");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 700, height: 200 }, deviceScaleFactor: 1 });
const V = 0xA1B2C3D4E5F6n; // 48 bits
const html = `<!doctype html><style>
body{margin:0} div,img{position:absolute;top:0;width:100px;height:100px;display:block}
#a{left:0;--v:${V};background:linear-gradient(90deg,
  rgb(mod(round(down,calc(var(--v) / ${2 ** 40})),256) mod(round(down,calc(var(--v) / ${2 ** 32})),256) mod(round(down,calc(var(--v) / ${2 ** 24})),256)) 50%,
  rgb(mod(round(down,calc(var(--v) / ${2 ** 16})),256) mod(round(down,calc(var(--v) / ${2 ** 8})),256) mod(var(--v),256)) 50%)}
#b{left:100px;background:linear-gradient(90deg,attr(l type(*)))}
#c{left:200px;background:linear-gradient(90deg,var(--l))}
@function --pick2(--a,--b,--c){result:var(--b)}
#d{left:300px;background:--pick2(attr(l type(*)))}
#e{left:400px;background:--pick2(var(--l))}
#f{left:500px;background:attr(c type(<color>))}
#g{left:600px;--n:attr(n type(<integer>));background:rgb(mod(round(down,calc(var(--n) / 65536)),256) mod(round(down,calc(var(--n) / 256)),256) mod(var(--n),256))}
</style>
<div id=a></div>
<img id=b l="#f00 50%,#0f0 50%" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">
<div id=c style="--l:#00f 50%,#ff0 50%"></div>
<div id=d l="#f00,#0f0,#00f"></div>
<div id=e style="--l:#f00,#0f0,#00f"></div>
<img id=f c="#12345678" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">
<img id=g n="11259375" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">`;
await page.setContent(html);
const png = await page.screenshot();
const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
const px = (x, y) => { const i = (y * info.width + x) * info.channels; return "#" + [data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join(""); };
console.log("48-bit var -> expect #a1b2c3 | #d4e5f6 :", px(25, 50), px(75, 50));
console.log("attr type(*) list in gradient -> expect #ff0000 | #00ff00 :", px(125, 50), px(175, 50));
console.log("var list in gradient -> expect #0000ff | #ffff00 :", px(225, 50), px(275, 50));
console.log("@function pick2(attr type(*)) -> #00ff00 if destructured:", px(350, 50));
console.log("@function pick2(var list) -> #00ff00 if destructured:", px(450, 50));
console.log("attr type(<color>) #12345678 on white ->", px(550, 50), await page.evaluate(() => getComputedStyle(document.getElementById("f")).backgroundColor));
console.log("attr type(<integer>) 0xABCDEF ->", px(650, 50));
await browser.close();
