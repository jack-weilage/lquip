// Probe 11: payload IS a list consumed directly by the decoder (gradient stop lists, per-layer lists).
const { withPage, close } = require('./lib.cjs');
const sharp = require('sharp');
(async () => {
  const css = `body{margin:0} img{display:block;width:300px;height:100px}
  .a{background:linear-gradient(90deg,attr(l type(*)))}
  .b{background:linear-gradient(attr(l type(*)))}                 /* payload contains the angle too */
  .c{background:radial-gradient(closest-side,attr(c type(<color>)),#0000),conic-gradient(attr(l type(*)))}
  .d{background:linear-gradient(90deg in oklab,attr(l type(*)))}
  .e{background:linear-gradient(#000 0 0) no-repeat,linear-gradient(#000 0 0) no-repeat,#fff;background-position:attr(l type(*));background-size:20px 20px}
  .f{background:linear-gradient(90deg,var(--l))}
  .g{background:linear-gradient(90deg,attr(l type(*)));background-size:300% 100%;background-position:50% 0}   /* sample middle stop as (nearly) solid */`;
  const body = `<img class=a l="#f00,#0f0,#00f"><img class=b l="90deg,#f00,#00f"><img class=c l="#f00,#0f0,#00f,#f00" c="#fff"><img class=d l="#f00,#0f0,#00f"><img class=e l="10px 10px,100px 50px"><img class=f style="--l:#f00,#0f0,#00f"><img class=g l="#f00,#0f0 33% 67%,#00f">`;
  const png = await withPage(`<style>${css}</style>${body}`, p => p.screenshot({ type: 'png' }), { width: 300, height: 700 });
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => { const o = (y * info.width + x) * info.channels; return [data[o], data[o + 1], data[o + 2]].join(','); };
  console.log('a left/mid/right', px(2, 50), px(150, 50), px(297, 50));
  console.log('b left/right', px(2, 150), px(297, 150));
  console.log('c centre / top / right', px(150, 250), px(150, 202), px(297, 250));
  console.log('d (oklab) quarter', px(75, 350), 'vs srgb quarter', px(75, 50));
  console.log('e squares at 15,15 and 105,55', px(15, 415), px(105, 455), 'bg', px(200, 420));
  console.log('f var list left/mid/right', px(2, 550), px(150, 550), px(297, 550));
  console.log('g sampled middle stop left/right', px(2, 650), px(297, 650));
  await close();
})();
