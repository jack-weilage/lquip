// Probe 04: paused @keyframes as decoders on a bare <img>.
//  a) negative animation-delay + step-end indexes a keyframe table that sets background-image directly
//  b) the table sets several UNREGISTERED custom properties that a normal background declaration consumes
//  c) registered <number> property + linear timing = free piecewise-linear interpolation (non-uniform dequantiser)
//  d) animation-name: attr(l type(<custom-ident>)) = dictionary lookup by string key
//  e) 4096-entry table still works
const { withPage, close } = require('./lib.cjs');
const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
(async () => {
  const N = 8;
  const col = i => `rgb(${i * 30}, ${255 - i * 30}, ${i * 7})`;
  const kfA = Array.from({ length: N }, (_, i) => `${(i * 100 / N).toFixed(4)}%{background-image:linear-gradient(${i * 10}deg,${col(i)},#000)}`).join('');
  const kfB = Array.from({ length: N }, (_, i) => `${(i * 100 / N).toFixed(4)}%{--p:${col(i)};--q:${i * 11}%}`).join('');
  const big = 4096;
  const kfE = Array.from({ length: big }, (_, i) => `${(i * 100 / big).toFixed(5)}%{--e:${i}}`).join('');
  const css = `
  img{display:block;width:40px;height:20px}
  @keyframes a{${kfA}}
  .a{animation:a ${N}s step-end paused;animation-delay:calc(attr(l type(<number>))*-1s)}
  @keyframes b{${kfB}}
  .b{animation:b ${N}s step-end paused;animation-delay:calc(attr(l type(<number>))*-1s);background:linear-gradient(90deg,var(--p) var(--q),#fff)}
  @property --t{syntax:"<number>";inherits:false;initial-value:0}
  @keyframes c{0%{--t:0}25%{--t:.1}50%{--t:.5}100%{--t:1}}
  .c{animation:c 1s linear paused;animation-delay:calc(attr(l type(<number>))*-.125s);background:rgb(calc(var(--t)*255) 0 0)}
  @keyframes kx{from,to{--d:11}} @keyframes ky{from,to{--d:22}}
  .d{animation:1s paused;animation-name:attr(l type(<custom-ident>))}
  @keyframes e{${kfE}}
  .e{animation:e ${big}s step-end paused;animation-delay:calc(attr(l type(<number>))*-1s)}
  `;
  let body = '';
  for (let i = 0; i < N; i++) body += `<img class=a l=${i} src="${GIF}"><img class=b l=${i} src="${GIF}"><img class=c l=${i} src="${GIF}">`;
  body += `<img class=d l=kx src="${GIF}"><img class=d l=ky src="${GIF}">`;
  for (const i of [0, 1, 1000, 4095]) body += `<img class=e l=${i} src="${GIF}">`;
  const got = await withPage(`<style>${css}</style>${body}`, p => p.evaluate(() => [...document.querySelectorAll('img')].map(e => {
    const s = getComputedStyle(e);
    return e.className + e.getAttribute('l') + ': ' + (e.className === 'a' ? s.backgroundImage : e.className === 'b' ? s.getPropertyValue('--p') + ' ' + s.getPropertyValue('--q') + ' -> ' + s.backgroundImage : e.className === 'c' ? s.getPropertyValue('--t') + ' ' + s.backgroundColor : e.className === 'd' ? s.getPropertyValue('--d') : s.getPropertyValue('--e'));
  })));
  console.log(got.join('\n'));
  await close();
})();
