import { chromium, probe } from "./lib.mjs";
console.log("JS: floor(1e17/72)%3 =", Math.floor(1e17 / 72) % 3, " exact:", (10n ** 17n / 72n) % 3n, " floor(1e17/72) =", Math.floor(1e17 / 72), " exact", 10n ** 17n / 72n);
const b = await chromium.launch();
const r = await probe(b, ["mod(round(down,var(--n)/72),3)", "calc(round(down,var(--n)/72) - 1388888888888888)", "calc(var(--n)/72 - 1388888888888888)", "calc(var(--n) - 100000000000000000)", "mod(1388888888888888,3)", "mod(1388888888888889,3)"], ["100000000000000000", "99999999999999999", "100000000000000016"], { raw: true });
console.log(r);
await b.close();
