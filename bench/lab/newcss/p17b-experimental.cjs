// Probe 17b (experimental flag): N-ary unprefixed cross-fade() and @mixin @result syntax.
const { chromium } = require('playwright');
const sharp = require('sharp');
(async () => {
  const b = await chromium.launch({ args: ['--enable-experimental-web-platform-features'] });
  const p = await b.newPage({ viewport: { width: 300, height: 200 } });
  await p.setContent(`<style>html,body{margin:0}
    @mixin --m(--c) { @result { background-color: var(--c); } }
    #t { width:100px;height:50px; @apply --m(rgb(1 2 3)); }
    #u { width:100px;height:50px;background-image:cross-fade(image(#f00) 25%, image(#0f0) 25%, image(#00f) 50%) }
    #v { width:100px;height:50px;background-image:cross-fade(linear-gradient(90deg,#000,#fff) 50%, linear-gradient(#000,#fff) 50%) }
    #w { width:100px;height:50px;background-image:cross-fade(image(#fff) 20%, image(#000)) }
    #x { width:100px;height:50px;--k:30;background-image:cross-fade(image(#fff) calc(var(--k)*1%), image(#808080) 20%, image(#000)) }
  </style><div id=t></div><div id=u></div><div id=v></div><div id=w></div><div id=x></div>`);
  const cs = await p.evaluate(() => ['t', 'u', 'v', 'w', 'x'].map(id => { const c = getComputedStyle(document.getElementById(id)); return id + ': ' + c.backgroundColor + ' | ' + c.backgroundImage.slice(0, 140); }));
  console.log(cs.join('\n'));
  const { data } = await sharp(await p.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x, y) => [0, 1, 2].map(c => data[(y * 300 + x) * 3 + c]).join('/');
  console.log('u centre (expect 64/64/128):', at(50, 75), '| v corners TL', at(2, 102), 'TR', at(97, 102), 'BL', at(2, 147), 'BR', at(97, 147), '| w (expect 51):', at(50, 175), '| x (expect .3*255+.2*128=102):', at(50, 225 > 199 ? 199 : 225));
  await b.close();
})();
