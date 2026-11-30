// Probe 3: @function for unpacking; list splitting through var() into function args; precision inside functions.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const reg = (name, syn, init) => `@property ${name}{syntax:"${syn}";inherits:false;initial-value:${init}}`;
  const N = 9007199254740991n - 12345678912345n; // 53-bit odd-ish
  const N2 = 6004799503160661n;
  const css = `
  ${reg('--o1','<number>',99)}${reg('--o2','<number>',99)}${reg('--o3','<number>',99)}${reg('--o4','<number>',99)}${reg('--o5','<number>',99)}${reg('--o6','<number>',99)}${reg('--o7','<number>',99)}${reg('--o8','<number>',99)}${reg('--o9','<number>',99)}
  ${reg('--c1','<color>','red')}${reg('--c2','<color>','red')}
  @function --b(--n, --d, --m) { result: mod(round(down, var(--n) / var(--d)), var(--m)); }
  @function --bt(--n <number>, --d <number>, --m <number>) returns <number> { result: mod(round(down, var(--n) / var(--d)), var(--m)); }
  @function --bi(--n <integer>, --d <integer>, --m <integer>) returns <integer> { result: mod(round(down, var(--n) / var(--d)), var(--m)); }
  @function --nth2(--a, --b, --c) { result: var(--b); }
  @function --nth3(--a, --b, --c) { result: var(--c); }
  @function --low(--a, --b: 5, --c: 6) { result: mod(var(--c), 2); }
  @function --loc(--n) { --t: calc(var(--n) / 4); --u: round(down, var(--t)); result: mod(var(--u), 2); }
  @function --col(--n) { result: rgb(mod(var(--n),256) mod(round(down,var(--n)/256),256) mod(round(down,var(--n)/65536),256)); }
  #t {
    --o1: --b(var(--n), ${1n<<50n}, 8);            /* untyped: top 3 bits */
    --o2: --b(var(--n), 1, 2);                      /* untyped: low bit */
    --o3: --bt(var(--n), 1, 2);                     /* typed <number>: low bit */
    --o4: --bi(var(--n), 1, 2);                     /* typed <integer> */
    --o5: --nth2(var(--l));                         /* does var() comma list split into args? */
    --o6: --nth3(var(--l));
    --o7: --low(var(--l));                          /* low bit of 3rd arg of list (53-bit) */
    --o8: --loc(var(--n));
    --o9: --nth2({1,2}, 7, 3);
    --c1: --col(var(--n));
  }`;
  const html = `<style>${css}</style><div id=t style="--n:${N};--l:${N},${N2},${N}"></div>`;
  const want = { '--o1': String(N >> 50n), '--o2': String(N & 1n), '--o3': String(N & 1n), '--o4': String(N&1n), '--o5': String(N2), '--o6': String(N), '--o7': String(N & 1n), '--o8': String((N >> 2n) & 1n), '--o9':'7', '--c1': `rgb(${N & 255n}, ${(N >> 8n) & 255n}, ${(N >> 16n) & 255n})` };
  const got = await withPage(html, p => p.evaluate(keys => { const cs = getComputedStyle(document.getElementById('t')); return Object.fromEntries(keys.map(k => [k, cs.getPropertyValue(k)])); }, Object.keys(want)));
  for (const k in want) console.log(k, 'got', got[k], 'want', want[k], got[k] === want[k] ? 'OK' : 'DIFF');
  await close();
})();
