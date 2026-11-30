import { chromium, probe } from "./lib.mjs";
const b = await chromium.launch();
// are typed <number> intermediates re-serialised (6 significant digits) when used through var() inside the function?
const r = await probe(b, ["calc(var(--n) + 0)", "calc(var(--p0) - 9007199254740990)", "calc(1/3)", "calc(var(--p2)*3000000 - 1000000)", "calc(var(--n)/7)", "calc(var(--p4) - 1286742750677284)"], ["9007199254740990"], { raw: true });
console.log(r);
await b.close();
