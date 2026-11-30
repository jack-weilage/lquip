// Probe 05b: precision of a payload hidden in the fractional digits of <img height>, read without an intermediate custom property.
const { withPage, close } = require('./lib.cjs');
const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
(async () => {
  const css = `img{width:10px;height:10px;background:rgb(mod(round(mod(attr(height type(*)),1)*1000000),256) mod(round(down,round(mod(attr(height type(*)),1)*1000000)/256),256) mod(round(down,round(mod(attr(height type(*)),1)*1000000)/65536),256))}`;
  const cases = [['200', 123456], ['800', 255], ['800', 999999], ['3000', 524287], ['3000', 1048575 % 1000000], ['12000', 987654]];
  const body = cases.map(([h, n]) => `<img width=300 height=${h}.${String(n).padStart(6, '0')} src="${GIF}">`).join('');
  const got = await withPage(`<style>${css}</style>${body}`, p => p.evaluate(() => [...document.querySelectorAll('img')].map(e => getComputedStyle(e).backgroundColor)));
  cases.forEach(([h, n], i) => console.log(`height=${h}.${String(n).padStart(6, '0')} expect rgb(${n % 256}, ${(n >> 8) % 256}, ${(n >> 16) % 256}) got ${got[i]}`));
  await close();
})();
