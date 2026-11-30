// Probe 9: pixel-level checks of rendering primitives from new CSS: image(), -webkit-cross-fade with calc weights + nesting,
// gradient "in oklab", if()-LUT, paused-animation LUT, list->args splitting, plus-lighter, mask-composite.
const { withPage, close } = require('./lib.cjs');
const sharp = require('sharp');
async function px(css, attrs, pts, tag = 'div', inner = '') {
  return withPage(`<style>html,body{margin:0;background:#fff}#t{width:200px;height:100px;display:block}${css}</style><${tag} id=t ${attrs}>${inner}</${tag}>`, async (p) => {
    const cs = await p.evaluate(() => getComputedStyle(document.getElementById('t')).backgroundImage.slice(0, 150));
    const shot = await p.screenshot({ clip: { x: 0, y: 0, width: 200, height: 100 } });
    const { data } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { cs, px: pts.map(([x, y]) => `(${x},${y})=` + [0, 1, 2].map(c => data[(y * 200 + x) * 3 + c]).join('/')) };
  }, { width: 220, height: 120 });
}
const show = (label, r) => console.log(`${label}\n   ${r.px.join('  ')}\n   bg: ${r.cs}`);
(async () => {
  const P = [[10, 50], [100, 50], [190, 50]];
  show('image(red) as layer + positioned half', await px('#t{background:image(#f00) 0 0/50% 100% no-repeat,image(#00f)}', '', P));
  show('-webkit-cross-fade(grad, grad, 25%)', await px('#t{background-image:-webkit-cross-fade(linear-gradient(#000,#000),linear-gradient(#fff,#fff),25%)}', '', P));
  show('cross-fade weight from calc(var)', await px('#t{--w:3;background-image:-webkit-cross-fade(linear-gradient(#000,#000),linear-gradient(#fff,#fff),calc(var(--w)*25%))}', '', P));
  show('nested cross-fade (3-way mean of R,G,B)', await px('#t{background-image:-webkit-cross-fade(linear-gradient(#f00,#f00),-webkit-cross-fade(linear-gradient(#0f0,#0f0),linear-gradient(#00f,#00f),50%),66.667%)}', '', P));
  show('cross-fade of two 90deg gradients (sum of ramps)', await px('#t{background-image:-webkit-cross-fade(linear-gradient(90deg,#000,#fff),linear-gradient(90deg,#fff,#000),50%)}', '', P));
  show('cross-fade with image(color)', await px('#t{background-image:-webkit-cross-fade(image(#000),image(#fff),50%)}', '', P));
  show('linear-gradient 90deg in srgb (default) black->white', await px('#t{background-image:linear-gradient(90deg,#000,#fff)}', '', P));
  show('linear-gradient 90deg in oklab', await px('#t{background-image:linear-gradient(90deg in oklab,#000,#fff)}', '', P));
  show('linear-gradient 90deg in srgb-linear', await px('#t{background-image:linear-gradient(90deg in srgb-linear,#000,#fff)}', '', P));
  show('red->blue in oklch longer hue', await px('#t{background-image:linear-gradient(90deg in oklch longer hue,#f00,#00f)}', '', P));
  show('colour hint 20%', await px('#t{background-image:linear-gradient(90deg,#000,20%,#fff)}', '', P));
  show('if() LUT on registered-free typed function arg', await px('@function --pal(--i <number>){result:if(style(--i:0):#e63946;style(--i:1):#f1faee;style(--i:2):#a8dadc;else:#1d3557)}#t{--n:27;background:image(--pal(mod(var(--n),4))) 0 0/50% 100% no-repeat,image(--pal(mod(round(down,var(--n)/4),4)))}', '', P));
  show('paused animation LUT (registered <color>)', await px('@property --c{syntax:"<color>";inherits:false;initial-value:#000}@keyframes k{0%{--c:#e63946}33.33%{--c:#f1faee}66.67%{--c:#a8dadc}100%{--c:#1d3557}}#t{--i:2;animation:k 3s linear calc(var(--i)*-1s) paused both;background:image(var(--c))}', '', P));
  show('paused animation LUT driven by attr()', await px('@property --c{syntax:"<color>";inherits:false;initial-value:#000}@keyframes k{0%{--c:#e63946}33.33%{--c:#f1faee}66.67%{--c:#a8dadc}100%{--c:#1d3557}}#t{animation:k 3s linear calc(attr(q type(<integer>))*-1s) paused both;background:image(var(--c))}', 'q=1', P));
  show('list in custom prop split into function args', await px('@function --w(--k <number>,--a,--b,--c){result:if(style(--k:0):var(--a);style(--k:1):var(--b);else:var(--c))}#t{background:image(--w(1,var(--l)))}', 'style="--l:#f00,#0f0,#00f"', P));
  show('attr type(*) list via custom prop split into args', await px('@function --w(--k <number>,--a,--b,--c){result:if(style(--k:0):var(--a);style(--k:1):var(--b);else:var(--c))}#t{--l:attr(q type(*));background:image(--w(2,var(--l)))}', 'q="#f00,#0f0,#00f"', P));
  show('attr type(<color>) hex -> channel math (r as luma, low nibble of g)', await px('#t{background:image(rgb(from attr(q type(<color>)) r r r)) 0 0/50% 100% no-repeat,image(rgb(from attr(q type(<color>)) calc(mod(g,16)*17) 0 0))}', 'q="#80a5ff"', P));
  show('background-blend-mode plus-lighter (unsupported?)', await px('#t{background:image(#400),image(#040),image(#004);background-blend-mode:plus-lighter}', '', P));
  show('children mix-blend-mode plus-lighter (additive)', await px('#t{position:relative;isolation:isolate;background:#000}#t i{position:absolute;inset:0;mix-blend-mode:plus-lighter}', '', P, 'div', '<i style="background:#400"></i><i style="background:#040"></i><i style="background:#004"></i>'));
  show('sibling-index() children as cells (no per-child data)', await px('#t{display:flex}#t b{flex:1;background:hsl(0 0% calc(mod(round(down,var(--n)/pow(4,sibling-index() - 1)),4)*33.33%))}', 'style="--n:27"', P, 'div', '<b></b><b></b><b></b>'));
  show('progress() dequantise', await px('#t{--v:2;background:image(hsl(0 0% calc(progress(var(--v),0,3)*100%)))}', '', P));
  show('mask-image radial + mask-composite on img-like element', await px('#t{background:#f00;mask:linear-gradient(90deg,#000,#0000),linear-gradient(#000 50%,#0000 0);mask-composite:intersect}', '', [[10, 20], [10, 80], [190, 20]]));
  await close();
})();
