// Probe 01: what already-present markup can CSS read? width/height/src/alt via typed attr(), attribute selectors on src.
const { withPage, close } = require('./lib.cjs');
const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
(async () => {
  const css = `
  img{display:block;width:60px;height:40px}
  .wh{--w:attr(width type(<number>),-1);--h:attr(height type(<number>),-1);--ar:calc(var(--w)/var(--h));
      --portrait:calc(1 - min(1,round(down,var(--w)/var(--h))));
      background:linear-gradient(calc(var(--portrait)*90deg),red,blue)}
  .srcnum{--n:attr(src type(<number>),-7)}
  .srcany{--n:attr(src type(*),nope)}
  .srcint{--n:attr(src type(<integer>),-7);--m:calc(var(--n) + 1)}
  .altnum{--n:attr(alt type(<number>),-7);--m:calc(var(--n)*2)}
  .srcset{--n:attr(srcset type(*),nope)}
  [src*="_a3"]{--a:3}[src*="_b7"]{--b:7}
  .sel{--v:calc(var(--a,0)*16 + var(--b,0))}
  .frag{--n:attr(src type(*),nope)}
  `;
  const body = `
  <img class=wh width=300 height=200 src="${GIF}">
  <img class=wh width=200 height=300 src="${GIF}">
  <img class=srcnum src="123456">
  <img class=srcany src="123456">
  <img class=srcany src="photo.jpg">
  <img class=srcint src="-123456">
  <img class=altnum alt="4242" src="${GIF}">
  <img class=srcset srcset="1234 1x" src="${GIF}">
  <img class=sel src="/img/photo_a3_b7.jpg">
  <img class=frag src="photo.jpg#123">
  `;
  const got = await withPage(`<style>${css}</style>${body}`, p => p.evaluate(() => [...document.querySelectorAll('img')].map(e => {
    const s = getComputedStyle(e);
    return e.className + ' | ' + ['--w', '--h', '--ar', '--portrait', '--n', '--m', '--a', '--b', '--v'].map(k => k + '=' + s.getPropertyValue(k)).filter(x => !x.endsWith('=')).join(' ') + ' | bg=' + s.backgroundImage.slice(0, 60);
  })));
  console.log(got.join('\n'));
  await close();
})();
