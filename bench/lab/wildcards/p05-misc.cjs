// Probe 05: (a) payload hidden in the fractional digits of the height attribute, (b) inset box-shadow / list-item
// marker / outline on a bare <img>, (c) can <picture> or the img's alt text host generated text.
const { withPage, close } = require('./lib.cjs');
const sharp = require('sharp');
(async () => {
  const red = 'data:image/png;base64,' + (await sharp({ create: { width: 8, height: 8, channels: 3, background: '#f00' } }).png().toBuffer()).toString('base64');
  const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  const css = `html,body{margin:0}
  .h{--h:attr(height type(<number>));--n:round(mod(var(--h),1)*1000000);--n9:round(mod(var(--h),1)*1000000000);
     --c:mod(var(--n),256);background:rgb(var(--c) 0 0);max-width:100%;height:auto;display:block}
  .sh{position:absolute;width:100px;height:100px;box-shadow:inset 30px 0 20px -10px #00f, inset -30px 0 20px -10px #0f0}
  .m{display:list-item;list-style:inside;position:absolute;left:300px;top:200px;width:100px;height:100px;background:#eee}
  .m::marker{content:"XX";color:#f00;font-size:40px}`;
  const body = `
  <img class=h width=300 height=200.123456 src="${GIF}">
  <img class=h width=300 height=200.999999 src="${GIF}">
  <img class=h width=1200 height=800.000255 src="${GIF}">
  <img class=h width=1200 height=800.123456789 src="${GIF}">
  <img class=h width=4000 height=3000.524287 src="${GIF}">
  <img class=sh style="left:0;top:700px" src="${red}">
  <img class=sh style="left:120px;top:700px" src="${GIF}">
  <img class=m src="${GIF}">`;
  const out = await withPage(`<style>${css}</style>${body}`, async p => {
    const vals = await p.evaluate(() => [...document.querySelectorAll('img.h')].map(e => { const s = getComputedStyle(e); return e.getAttribute('height') + ' -> n=' + s.getPropertyValue('--n') + ' bg=' + s.backgroundColor + ' box=' + e.getBoundingClientRect().width + 'x' + e.getBoundingClientRect().height + ' n9=' + s.getPropertyValue('--n9'); }));
    const png = await p.screenshot({ type: 'png', fullPage: true });
    return { vals, png };
  }, { width: 1300, height: 900 });
  console.log(out.vals.join('\n'));
  const { data, info } = await sharp(out.png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)].join(',');
  // find the y offset of the shadow images
  const top = await 0;
  console.log('page height', info.height);
  await close();
  // second page for pixel checks at known coordinates
  const { withPage: wp, close: cl } = require('./lib.cjs');
  const png2 = await wp(`<style>${css}</style><img class=sh style="left:0;top:0" src="${red}"><img class=sh style="left:120px;top:0" src="${GIF}"><img class=m style="left:300px;top:0" src="${GIF}">`, p => p.screenshot({ type: 'png' }), { width: 500, height: 120 });
  const r = await sharp(png2).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const p2 = (x, y) => [...r.data.subarray((y * r.info.width + x) * 3, (y * r.info.width + x) * 3 + 3)].join(',');
  console.log('inset shadow, loaded img: x=5', p2(5, 50), 'centre', p2(50, 50), 'x=95', p2(95, 50));
  console.log('inset shadow, blank img:  x=5', p2(125, 50), 'x=25', p2(145, 50), 'centre', p2(170, 50), 'x=95', p2(215, 50));
  let redPx = 0; for (let y = 0; y < 100; y++) for (let x = 230; x < 420; x++) { const v = p2(x, y).split(',').map(Number); if (v[0] > 200 && v[1] < 80) redPx++; }
  console.log('list-item marker red pixels on/near img:', redPx);
  await cl();
})();
