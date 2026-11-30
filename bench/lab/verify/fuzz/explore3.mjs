// what do the field expressions evaluate to for non-integer / huge / keyword payloads? (dct-d16 fields: gain, 2nd field, top field)
import { chromium, probe } from "./lib.mjs";
const b = await chromium.launch();
const ps = ["-1", "-2", "1e15", "123456.7", ".5", "NaN", "infinity", "-infinity", "9".repeat(40), "9".repeat(400), "1e400", "-1e400", "1e-400", "calc(100 + 23)", "8766887244595200", "9007199254740993"];
const r = await probe(b, ["mod(var(--n),4)", "mod(round(down,var(--n)/4),2)", "mod(round(down,var(--n)/31310311587840),14)", "round(down,var(--n)/438344362229760)", "var(--n)"], ps, { raw: true });
ps.forEach((p, i) => console.log((p.length > 30 ? `${p.slice(0, 12)}…(${p.length} chars)` : p).padEnd(28), "=> gain | L2,3 | L0,1 | L0,0(top) | n :", r[i]));
await b.close();
