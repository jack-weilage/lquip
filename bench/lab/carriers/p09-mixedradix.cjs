// Probe 9: randomized mixed-radix field extraction near the 2^53 limit: mod(round(down, N / d), m).
const { withPage, close } = require('./lib.cjs');
(async () => {
  const rb = (bits) => { let n = 0n; for (let i = 0; i < bits; i++) n = (n << 1n) | BigInt(Math.random() < 0.5 ? 1 : 0); return n; };
  const T = 3000; let css = `@property --o{syntax:"<number>";inherits:false;initial-value:-1}`; let body = ''; const want = [];
  for (let i = 0; i < T; i++) {
    let N = (1n << 52n) | rb(52); const m = BigInt(2 + Math.floor(Math.random() * 1000));
    let d = rb(1 + Math.floor(Math.random() * 50)) + 1n;
    if (i % 3 === 0) { const k = N / d; N = k * d - (i % 2 ? 1n : 0n); if (N >= (1n << 53n)) N -= d; } // adversarial: exact multiple, or one below
    if (i % 7 === 0) d = 10n ** BigInt(1 + (i % 15));
    css += `#t${i}{--o:mod(round(down,var(--n)/${d}),${m})}`; body += `<i id=t${i} style="--n:${N}"></i>`; want.push(String((N / d) % m));
  }
  const got = await withPage(`<style>${css}</style>${body}`, p => p.evaluate(T => [...Array(T)].map((_, i) => getComputedStyle(document.getElementById('t' + i)).getPropertyValue('--o')), T));
  let bad = 0; got.forEach((g, i) => { if (g !== want[i]) { if (bad < 5) console.log('DIFF', i, g, want[i]); bad++; } });
  console.log(`mixed-radix extraction errors: ${bad}/${T} (N in [2^52,2^53))`);
  await close();
})();
