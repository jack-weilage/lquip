// Probe: how many bits can one CSS number carry through each carrier in Chromium?
// For each carrier we extract bit k of value V via mod(round(down, V / 2^k), 2) and read it back
// through a registered <integer> property. Reports the largest N for which all bits of several
// N-bit test values decode exactly.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch();
const page = await browser.newPage();
const MAXB = 56;
let props = "";
for (let k = 0; k < MAXB; k++) props += `@property --b${k}{syntax:"<integer>";inherits:false;initial-value:-1}\n`;
const decl = (src) => Array.from({ length: MAXB }, (_, k) => `--b${k}:mod(round(down,calc(${src} / ${2 ** k})),2);`).join("");
const html = `<!doctype html><style>
${props}
@property --ri{syntax:"<integer>";inherits:false;initial-value:0}
@property --rn{syntax:"<number>";inherits:false;initial-value:0}
.var{${decl("var(--v)")}}
.reg-int{--ri:var(--v);${decl("var(--ri)")}}
.reg-num{--rn:var(--v);${decl("var(--rn)")}}
.attr-num{${decl("attr(v type(<number>))")}}
.attr-int{${decl("attr(v type(<integer>))")}}
</style><div id=t></div>`;
await page.setContent(html);
function rnd(bits) { // random value with top bit set
  let v = 1n; for (let i = 1; i < bits; i++) v = (v << 1n) | BigInt(Math.random() < 0.5 ? 1 : 0); return v;
}
const out = {};
for (const carrier of ["var", "reg-int", "reg-num", "attr-num", "attr-int"]) {
  let maxOk = 0;
  for (let bits = 8; bits <= 54; bits++) {
    let ok = true;
    const tests = [(1n << BigInt(bits)) - 1n, (1n << BigInt(bits)) - 2n, rnd(bits), rnd(bits), rnd(bits) | 1n];
    for (const v of tests) {
      const got = await page.evaluate(({ carrier, v, bits }) => {
        const t = document.getElementById("t");
        t.className = carrier;
        if (carrier.startsWith("attr")) { t.setAttribute("v", v); t.style.removeProperty("--v"); }
        else t.style.setProperty("--v", v);
        const cs = getComputedStyle(t);
        let s = "";
        for (let k = bits - 1; k >= 0; k--) s += cs.getPropertyValue("--b" + k).trim();
        return s;
      }, { carrier, v: v.toString(), bits });
      if (got !== v.toString(2)) { ok = false; if (bits <= 34) console.log(carrier, bits, "FAIL", v.toString(2), got); break; }
    }
    if (ok) maxOk = bits; else break;
  }
  out[carrier] = maxOk;
}
console.log(JSON.stringify(out));
// Also: what does an unregistered custom property serialise big ints to?
console.log(await page.evaluate(() => { const t = document.getElementById("t"); t.className=""; t.style.setProperty("--v","1234567"); t.style.setProperty("width","calc(var(--v) * 1px)"); return [getComputedStyle(t).getPropertyValue("--v"), getComputedStyle(t).width]; }));
await browser.close();
