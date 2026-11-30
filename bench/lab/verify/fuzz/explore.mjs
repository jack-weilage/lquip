import { chromium, probe } from "./lib.mjs";
const b = await chromium.launch();
console.log(await b.version());
const T = 2n ** 53n;
const ps = [T - 2n, T - 1n, T, T + 1n, T + 2n, T + 3n, 8766887244595199n, 8766887244595200n, 123456789012345678n].map(String);
// number parsing: difference from 2^53 and from a nearby representable value
const r = await probe(b, ["calc(var(--n) - 9007199254740992)", "calc(var(--n) - 8766887244595200)", "mod(var(--n),4)", "round(down,var(--n)/438344362229760)", "calc(var(--n)/3)", "var(--n)"], ps, { raw: true });
ps.forEach((p, i) => console.log(p, "=>", r[i]));
// true division or reciprocal multiply? 49*(1/49) != 1 in double
const r2 = await probe(b, ["round(down,var(--n)/49)", "round(down,var(--n)/216)", "round(down,var(--n)/1512)", "calc(var(--n)/49 - 1)"], ["49", "216", "1512", "98"], { raw: true });
console.log(r2);
await b.close();
