// Probe 7: pixel-level verification. Payload in a non-style attribute, expanded by a @function that returns a whole
// multi-layer background; every one of 53 bits is drawn as a black/white stripe and read back from a screenshot.
const { withPage, close } = require('./lib.cjs');
const sharp = require('sharp');
(async () => {
  const B = 53;
  let stops = [];
  for (let k = 0; k < B; k++) stops.push(`rgb(calc(255*mod(round(down,var(--n)/${(1n << BigInt(k)).toString()}),2)) 0 0) ${k * 10}px ${(k + 1) * 10}px`);
  const css = `
  @function --q(--n, --m, --c) { result: linear-gradient(90deg, ${stops.join(',')}) 0 0/100% 10px no-repeat,
      linear-gradient(90deg, ${stops.join(',').replaceAll('--n', '--m').replaceAll(' 0 0)', ' 0 255)')}) 0 10px/100% 10px no-repeat,
      linear-gradient(var(--c), var(--c)) 0 20px/100% 10px no-repeat; }
  img{display:block;width:${B * 10}px;height:30px;background:attr(l type(*))}
  .v{background:--q(min(attr(l type(*))),max(attr(l type(*))),#00f)}`;
  const cases = [];
  const rnd = () => { let n = 0n; for (let i = 0; i < 53; i++) n = (n << 1n) | BigInt(Math.random() < 0.5 ? 1 : 0); return n; };
  for (let i = 0; i < 12; i++) cases.push([rnd(), rnd()]);
  cases.push([9007199254740991n, 1n]);
  let body = '';
  cases.forEach(([a, b], i) => { body += i % 2 ? `<img l="--q(${a},${b},#0f0)">` : `<img class=v l="${a < b ? a : b},${a < b ? b : a}">`; });
  const png = await withPage(`<style>body{margin:0}${css}</style>${body}`, p => p.screenshot({ type: 'png' }), { width: 600, height: cases.length * 30 });
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => { const o = (y * info.width + x) * info.channels; return [data[o], data[o + 1], data[o + 2]]; };
  let bad = 0, total = 0;
  cases.forEach(([a, b], i) => {
    if (!(i % 2)) { if (a > b) [a, b] = [b, a]; }
    for (let k = 0; k < B; k++) {
      const p1 = px(k * 10 + 5, i * 30 + 5), p2 = px(k * 10 + 5, i * 30 + 15);
      total += 2;
      if ((p1[0] > 127 ? 1n : 0n) !== ((a >> BigInt(k)) & 1n)) bad++;
      if ((p2[0] > 127 ? 1n : 0n) !== ((b >> BigInt(k)) & 1n)) bad++;
    }
    const p3 = px(5, i * 30 + 25);
    if (i < 2) console.log('row', i, 'third stripe colour', p3);
  });
  console.log(`pixel bit errors: ${bad} / ${total}`);
  await close();
})();
