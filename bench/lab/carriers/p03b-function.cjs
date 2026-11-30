// Probe 3b: does a comma list in a custom property split into @function args? typed-arg precision.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const reg = (name, syn, init) => `@property ${name}{syntax:"${syn}";inherits:false;initial-value:${init}}`;
  const A = 9007199254740991n, B = 6004799503160661n, C = 4503599627370497n;
  let css = '';
  for (let i = 1; i <= 14; i++) css += reg('--o' + i, '<number>', 99);
  css += `
  @function --nth2(--a, --b, --c) { result: var(--b); }
  @function --low2(--a, --b: 4, --c: 6) { result: mod(var(--b), 2); }
  @function --low3(--a, --b: 4, --c: 6) { result: mod(var(--c), 2); }
  @function --hi3(--a, --b: 4, --c: 6) { result: round(down, var(--c) / ${1n << 50n}); }
  @function --lowt(--n <number>) returns <number> { result: mod(var(--n), 2); }
  @function --lowi(--n <integer>) returns <integer> { result: mod(var(--n), 2); }
  @function --lowany(--n type(*)) { result: mod(var(--n), 2); }
  @function --sp(--a, --b) { result: var(--b); }
  #t {
    --o1: --nth2(var(--s));       /* small list 11,22,33 */
    --o2: --low2(var(--l));
    --o3: --low3(var(--l));
    --o4: --hi3(var(--l));
    --o5: --lowt(var(--n));       /* typed number arg: 53-bit low bit */
    --o6: --lowi(var(--n));
    --o7: --lowany(var(--n));
    --o8: --lowt(1048577);        /* typed number 2^20+1 */
    --o9: --lowt(16777217);       /* 2^24+1 */
    --o10: --lowi(2147483647);
    --o11: --lowi(4294967297);
    --o12: --low2(var(--sp));     /* space separated does not split */
    --o13: --lowt(123456789);
    --o14: --lowt(1234567);
  }`;
  const html = `<style>${css}</style><div id=t style="--n:${A};--l:${A},${B},${C};--s:11,22,33;--sp:11 23 33"></div>`;
  const want = { '--o1': '22', '--o2': '1', '--o3': '1', '--o4': String(C >> 50n), '--o5': '1', '--o6': '1', '--o7': '1', '--o8': '1', '--o9': '1', '--o10': '1', '--o11': '1', '--o12': '?', '--o13':'1','--o14':'1' };
  const got = await withPage(html, p => p.evaluate(keys => { const cs = getComputedStyle(document.getElementById('t')); return Object.fromEntries(keys.map(k => [k, cs.getPropertyValue(k)])); }, Object.keys(want)));
  for (const k in want) console.log(k, 'got', got[k], 'want', want[k], got[k] === want[k] ? 'OK' : 'DIFF');
  await close();
})();
