// Probe 14: lookup tables. (a) paused-animation keyframes as an index->value LUT, (b) if(style()) chain.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const pal = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#123456', '#abcdef', '#000000', '#ffffff'];
  const css = `@property --c{syntax:"<color>";inherits:false;initial-value:#000}
  @property --w{syntax:"<number>";inherits:false;initial-value:0}
  @keyframes lut{${pal.map((p, i) => `${(i * 100 / pal.length).toFixed(2)}%{--c:${p};--w:${i * i}}`).join('')}100%{--c:${pal[7]};--w:49}}
  .a{animation:lut ${pal.length}s linear paused both;animation-delay:calc(mod(attr(l type(*)),8)*-1s);background:var(--c)}
  .b{--i:mod(attr(l type(*)),8);--c:if(${pal.map((p, i) => `style(--i = ${i}):${p}`).join(';')})}`;
  let body = ''; for (let i = 0; i < 8; i++) body += `<img class=a l="${1000 + i}"><img class=b l="${1000 + i}">`;
  const got = await withPage(`<style>${css}</style>${body}`, p => p.evaluate(() => [...document.querySelectorAll('img')].map(e => getComputedStyle(e).getPropertyValue('--c') + '/' + getComputedStyle(e).getPropertyValue('--w') + '/' + getComputedStyle(e).backgroundColor)));
  for (let i = 0; i < 8; i++) console.log(pal[i], '| keyframes:', got[2 * i], '| if():', got[2 * i + 1]);
  await close();
})();
