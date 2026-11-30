// Probe 5: hex colours as carriers; channel exactness and nibble slicing via relative colour syntax.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const reg = (name, syn, init) => `@property ${name}{syntax:"${syn}";inherits:false;initial-value:${init}}`;
  // exhaustive check: for every byte value v in r and alpha, do we recover both nibbles exactly?
  let css = reg('--hi', '<color>', 'red') + reg('--lo', '<color>', 'red') + reg('--ahi', '<color>', 'red') + reg('--alo', '<color>', 'red') + reg('--a8', '<color>', 'red') + reg('--bit', '<color>', 'red');
  css += `.t{
    --hi: rgb(from var(--l) calc(round(down, r / 16)) calc(round(down, g / 16)) calc(round(down, b / 16)));
    --lo: rgb(from var(--l) calc(mod(r, 16)) calc(mod(g, 16)) calc(mod(b, 16)));
    --a8: rgb(from var(--l) calc(round(alpha * 255)) calc(alpha * 255) 0 / 1);
    --ahi: rgb(from var(--l) calc(round(down, round(alpha * 255) / 16)) 0 0 / 1);
    --alo: rgb(from var(--l) calc(mod(round(alpha * 255), 16)) 0 0 / 1);
    --bit: rgb(from var(--l) calc(mod(round(down, r / 4), 2) * 255) calc(mod(round(down, g / 32), 2) * 255) calc(mod(round(down,round(alpha * 255)/2), 2) * 255) / 1);
  }`;
  let body = '';
  const hex = v => v.toString(16).padStart(2, '0');
  for (let v = 0; v < 256; v++) body += `<i class=t style="--l:#${hex(v)}${hex(255 - v)}${hex((v * 7) & 255)}${hex(v)}"></i>`;
  const got = await withPage(`<style>${css}</style>${body}`, p => p.evaluate(() => [...document.querySelectorAll('.t')].map(el => { const cs = getComputedStyle(el); return ['--hi', '--lo', '--a8', '--ahi', '--alo', '--bit'].map(k => cs.getPropertyValue(k)); })));
  let bad = { hi: 0, lo: 0, a8: 0, a8raw: 0, ahi: 0, alo: 0, bit: 0 };
  const parse = s => s.replace(/^color\(srgb/, "").match(/-?[\d.]+(e-?\d+)?/g).map(x => Math.round(Number(x) * 255 * 1000) / 1000);
  for (let v = 0; v < 256; v++) {
    const r = v, g = 255 - v, b = (v * 7) & 255, a = v;
    const [hi, lo, a8, ahi, alo, bit] = got[v].map(parse);
    if (hi[0] !== r >> 4 || hi[1] !== g >> 4 || hi[2] !== b >> 4) bad.hi++;
    if (lo[0] !== (r & 15) || lo[1] !== (g & 15) || lo[2] !== (b & 15)) bad.lo++;
    if (a8[0] !== a) bad.a8++;
    if (a8[1] !== a) bad.a8raw++;
    if (ahi[0] !== a >> 4) bad.ahi++;
    if (alo[0] !== (a & 15)) bad.alo++;
    if (bit[0] !== ((r >> 2) & 1) * 255 || bit[1] !== ((g >> 5) & 1) * 255 || bit[2] !== ((a >> 1) & 1) * 255) bad.bit++;
  }
  console.log('mismatches over 256 values:', bad, 'sample', got[137]);

  // other forms
  const css2 = reg('--c', '<color>', 'red') + reg('--o', '<number>', 99) + `
   @function --ch(--c <color>) returns <number> { result: calc(1); }
   #a{--c: rgb(from var(--l) r g b / alpha)}          /* identity */
   #b{--c: oklch(from var(--l) l c h)}
   #c{--c: rgb(from var(--l) calc(r + var(--n)) g b)}  /* mixing numbers and colour channels */
   #d{--o: calc(r)}                                    /* channel keyword outside colour => invalid */
   #e{--c: color-mix(in srgb, var(--l) 50%, #000)}
   #f{--c: rgb(from #abc r g b)}                       /* hex3 expands to aa bb cc */
   #g{--c: rgb(from #abcd r g b / alpha)}
   #h{--c: rgb(from var(--l) calc(r*256 + g - 43981) 0 0)}  /* 16-bit field from two channels: 0xabcd=43981 -> 0 */
   #i{--c: rgb(from rgb(from var(--l) calc(mod(r,16)) 0 0) calc(r*17) 0 0)} /* nested relative colours */
   #j{--c: hsl(from var(--l) calc(r) 50% 50%)}        /* r keyword not valid in hsl(from) */
   #k{--c: rgb(from var(--l) calc(255 * sign(r - 127.5)) 0 0)}
   #m{--c: rgb(from color(srgb 0.5019607843 0 0) calc(mod(r,16)) 0 0)}
  `;
  const ids = 'abcdefghijkm'.split('');
  const got2 = await withPage(`<style>${css2}</style>` + ids.map(i => `<i id=${i} style="--l:#89abcdef;--n:10"></i>`).join(''), p => p.evaluate(ids => ids.map(i => { const cs = getComputedStyle(document.getElementById(i)); return i + ': c=' + cs.getPropertyValue('--c') + ' o=' + cs.getPropertyValue('--o'); }), ids));
  console.log(got2.join('\n'));
  await close();
})();
