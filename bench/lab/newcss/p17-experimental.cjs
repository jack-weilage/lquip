// Probe 17: what the same Chromium unlocks with --enable-experimental-web-platform-features (pipeline preview, NOT shipped).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--enable-experimental-web-platform-features'] });
  const p = await b.newPage();
  await p.setContent(`<style id=s>
    @mixin --m(--c) { background-color: var(--c); border: 3px solid var(--c); }
    @mixin --lq() { background: linear-gradient(red, blue); background-blend-mode: hard-light; }
    #t { @apply --m(rgb(1 2 3)); }
    #u { @apply --lq(); }
    @function --w(--k <number>, --a, --b, --c) { result: if(style(--k: 0): var(--a); style(--k: 1): var(--b); else: var(--c)); }
    #v { --l: 10, 20, 30; --o: --w(1, var(--l)...); --p: calc(inherit(--q, 5) + 1); z-index: calc(inherit(--q, 5) + 1); position: relative }
  </style><div style="--q:41"><div id=t></div><div id=u></div><div id=v></div></div>`);
  const out = await p.evaluate(() => {
    const cs = (id) => getComputedStyle(document.getElementById(id));
    const sup = {
      'at-rule(@mixin)': CSS.supports('at-rule(@mixin)'),
      'cross-fade() unprefixed': CSS.supports('background-image', 'cross-fade(linear-gradient(red,red) 50%, linear-gradient(blue,blue))'),
      'inherit() in width': CSS.supports('width', 'calc(inherit(--x) * 1px)'),
      'calc-mix()': CSS.supports('width', 'calc-mix(50%, 1px, 2px)'),
      'color-mix 3 colors': CSS.supports('color', 'color-mix(in oklab, red, blue, green)'),
      'ident()': CSS.supports('view-transition-name', 'ident("a" 1)'),
      'mesh-gradient()': CSS.supports('background-image', 'mesh-gradient(red, blue)'),
      'freeform-gradient()': CSS.supports('background-image', 'freeform-gradient(red 0 0, blue 100% 100%)'),
      'gradient easing': CSS.supports('background-image', 'linear-gradient(red, ease-in-out, blue)'),
      'background-blend-mode plus-lighter': CSS.supports('background-blend-mode', 'plus-lighter'),
      'element()': CSS.supports('background-image', 'element(#a)'),
      'random element-shared': CSS.supports('width', 'random(element-shared, 1px, 2px)'),
      'stripes()': CSS.supports('border-color', 'stripes(red 1fr, blue 1fr)'),
      'toggle()': CSS.supports('color', 'toggle(red, blue)'),
      'first-valid()': CSS.supports('color', 'first-valid(red)'),
      'image(color)': CSS.supports('background-image', 'image(red)'),
      'attr() in url? src(attr())': CSS.supports('background-image', 'src(attr(x))'),
      'counter() in calc': CSS.supports('width', 'calc(counter(c) * 1px)'),
      'string functions? substring': CSS.supports('content', 'substring("abc", 1, 2)'),
      '@function returns with if media': true,
    };
    return { sup, mixinBg: cs('t').backgroundColor + ' / border ' + cs('t').borderTopWidth, mixinLq: cs('u').backgroundImage + ' / ' + cs('u').backgroundBlendMode, spread: cs('v').getPropertyValue('--o'), inheritFn: cs('v').zIndex, rules: [...document.getElementById('s').sheet.cssRules].map(r => r.constructor.name) };
  });
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
