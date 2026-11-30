// Probe 1: numeric precision of bit extraction in Chromium calc().
const { withPage, close } = require('./lib.cjs');
(async () => {
  // For a random N with B bits, extract every bit via mod(round(down, N / 2^k), 2) into registered <number>/<integer> props.
  function rnd(bits) { let n = 1n; for (let i = 1; i < bits; i++) n = (n << 1n) | BigInt(Math.random() < 0.5 ? 1 : 0); return n; }
  const results = [];
  for (const B of [20, 24, 25, 30, 31, 32, 33, 40, 48, 52, 53, 54, 60, 64]) {
    for (const reg of ['none', 'number', 'integer']) {
      for (const outSyntax of ['<number>', '<integer>']) {
        let okAll = true, firstFail = null;
        for (let trial = 0; trial < 6; trial++) {
          let N = rnd(B);
          if (trial === 0) N = (1n << BigInt(B)) - 1n;
          if (trial === 1) N = (1n << BigInt(B - 1)) + 1n;
          let props = '', decl = '';
          for (let k = 0; k < B; k++) {
            props += `@property --o${k}{syntax:"${outSyntax}";inherits:false;initial-value:7}`;
            decl += `--o${k}:mod(round(down,var(--n)/${(1n << BigInt(k)).toString()}),2);`;
          }
          if (reg !== 'none') props += `@property --n{syntax:"<${reg}>";inherits:false;initial-value:0}`;
          const html = `<style>${props} #t{${decl}}</style><div id=t style="--n:${N}"></div>`;
          const got = await withPage(html, p => p.evaluate((B) => { const cs = getComputedStyle(document.getElementById('t')); const r = []; for (let k = 0; k < B; k++) r.push(cs.getPropertyValue('--o' + k)); return r; }, B));
          let bad = [];
          for (let k = 0; k < B; k++) { const want = String((N >> BigInt(k)) & 1n); if (got[k].trim() !== want) bad.push(`${k}:${got[k]}!=${want}`); }
          if (bad.length) { okAll = false; firstFail ??= `N=${N} bad=${bad.slice(0, 4).join(',')} (${bad.length})`; }
        }
        results.push({ B, reg, outSyntax, ok: okAll, firstFail });
      }
    }
  }
  for (const r of results) console.log(`${r.B} bits  --n:${r.reg.padEnd(8)} out:${r.outSyntax.padEnd(10)} ${r.ok ? 'EXACT' : 'FAIL ' + r.firstFail}`);
  await close();
})();
