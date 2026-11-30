// Probe 1: which modern CSS features parse in this Chromium (CSS.supports + at-rule presence).
const { withPage, close } = require('./lib.cjs');
const decl = {
  'if() in property': ['width', 'if(style(--x: 1): 1px; else: 2px)'],
  'if() media()': ['width', 'if(media(width > 1px): 1px; else: 2px)'],
  'if() supports()': ['width', 'if(supports(color: red): 1px; else: 2px)'],
  'attr() typed <number>': ['opacity', 'attr(data-x type(<number>), 1)'],
  'attr() typed <color>': ['color', 'attr(data-x type(<color>), red)'],
  'attr() raw-string': ['content', 'attr(data-x raw-string)'],
  'attr() px unit': ['width', 'attr(data-x px, 1px)'],
  'attr() type(*)': ['--x', 'attr(data-x type(*))'],
  'sibling-index()': ['width', 'calc(sibling-index() * 1px)'],
  'sibling-count()': ['width', 'calc(sibling-count() * 1px)'],
  'random()': ['width', 'random(1px, 2px)'],
  'random() element-shared': ['width', 'random(element-shared, 1px, 2px)'],
  'progress()': ['opacity', 'progress(5, 0, 10)'],
  'calc-size()': ['width', 'calc-size(auto, size)'],
  'interpolate-size': ['interpolate-size', 'allow-keywords'],
  'field-sizing': ['field-sizing', 'content'],
  'round()': ['width', 'round(down, 5px, 2px)'],
  'mod()': ['width', 'mod(5px, 2px)'],
  'rem()': ['width', 'rem(5px, 2px)'],
  'pow()': ['opacity', 'pow(2, 0.5)'],
  'sqrt()': ['opacity', 'sqrt(0.5)'],
  'hypot()': ['width', 'hypot(3px, 4px)'],
  'log()': ['opacity', 'log(2)'],
  'exp()': ['opacity', 'exp(-1)'],
  'sin()': ['opacity', 'sin(1)'],
  'atan2()': ['rotate', 'atan2(1, 1)'],
  'abs()': ['width', 'abs(-5px)'],
  'sign()': ['opacity', 'sign(-5)'],
  'clamp()': ['width', 'clamp(1px, 2px, 3px)'],
  'relative color rgb(from)': ['color', 'rgb(from red r g b / 50%)'],
  'relative color oklab(from) calc': ['color', 'oklab(from red calc(l * .5) a b)'],
  'relative color from currentcolor': ['color', 'oklch(from currentcolor l c h)'],
  'color-mix()': ['color', 'color-mix(in oklab, red 30%, blue)'],
  'color-mix() >2 colors': ['color', 'color-mix(in oklab, red, blue, green)'],
  'color-mix() no percentages/space default': ['color', 'color-mix(red, blue)'],
  'contrast-color()': ['color', 'contrast-color(red)'],
  'light-dark()': ['color', 'light-dark(red, blue)'],
  'color() display-p3': ['color', 'color(display-p3 1 0 0)'],
  'color(from) xyz': ['color', 'color(from red xyz x y z)'],
  'gradient in oklab': ['background-image', 'linear-gradient(in oklab, red, blue)'],
  'gradient in oklch longer hue': ['background-image', 'linear-gradient(in oklch longer hue, red, blue)'],
  'gradient color hint': ['background-image', 'linear-gradient(red, 30%, blue)'],
  'gradient double-position stops': ['background-image', 'linear-gradient(red 0 50%, blue 0)'],
  'conic from/at': ['background-image', 'conic-gradient(from 45deg at 30% 30%, red, blue)'],
  'radial in oklab': ['background-image', 'radial-gradient(in oklab, red, blue)'],
  'gradient calc() positions with var': ['background-image', 'linear-gradient(red calc(10% * var(--x)), blue)'],
  'image(color)': ['background-image', 'image(red)'],
  'image-set()': ['background-image', 'image-set(linear-gradient(red, blue) 1x)'],
  'cross-fade() unprefixed': ['background-image', 'cross-fade(linear-gradient(red, red) 50%, linear-gradient(blue, blue))'],
  '-webkit-cross-fade()': ['background-image', '-webkit-cross-fade(linear-gradient(red, red), linear-gradient(blue, blue), 50%)'],
  'element()': ['background-image', 'element(#a)'],
  'paint()': ['background-image', 'paint(foo)'],
  'mesh-gradient()': ['background-image', 'mesh-gradient(red, blue)'],
  'freeform-gradient()': ['background-image', 'freeform-gradient(red 0 0, blue 100% 100%)'],
  'shape()': ['clip-path', 'shape(from 0 0, line to 10px 10px, close)'],
  'shape() in offset-path': ['offset-path', 'shape(from 0 0, curve to 10px 10px with 5px 0)'],
  'corner-shape': ['corner-shape', 'squircle'],
  'corner-shape superellipse()': ['corner-shape', 'superellipse(1.5)'],
  'mask-composite': ['mask-composite', 'intersect'],
  'mask-mode luminance': ['mask-mode', 'luminance'],
  'mask-image gradient': ['mask-image', 'linear-gradient(red, blue)'],
  'background-clip: text': ['background-clip', 'text'],
  'background-clip: border-area': ['background-clip', 'border-area'],
  'background-blend-mode plus-lighter': ['background-blend-mode', 'plus-lighter'],
  'mix-blend-mode plus-lighter': ['mix-blend-mode', 'plus-lighter'],
  'mix-blend-mode plus-darker': ['mix-blend-mode', 'plus-darker'],
  'background-blend-mode hard-light': ['background-blend-mode', 'hard-light'],
  'backdrop-filter': ['backdrop-filter', 'blur(4px)'],
  'filter blur': ['filter', 'blur(4px)'],
  'filter url()': ['filter', 'url(#f)'],
  'image-rendering pixelated': ['image-rendering', 'pixelated'],
  'inherit()': ['--y', 'inherit(--x)'],
  'inherit() in width': ['width', 'calc(inherit(--x) * 1px)'],
  'first-valid()': ['color', 'first-valid(red)'],
  'toggle()': ['color', 'toggle(red, blue)'],
  'anchor()': ['top', 'anchor(bottom)'],
  'anchor-size()': ['width', 'anchor-size(width)'],
  'view-transition-name': ['view-transition-name', 'x'],
  'animation-timeline scroll()': ['animation-timeline', 'scroll()'],
  'container-type': ['container-type', 'inline-size'],
  'text-box-trim': ['text-box-trim', 'trim-both'],
  'reading-flow': ['reading-flow', 'flex-visual'],
  'position-area': ['position-area', 'top'],
  'dynamic-range-limit': ['dynamic-range-limit', 'standard'],
  'border-shape': ['border-shape', 'circle()'],
  'overlay': ['overlay', 'auto'],
  'calc() with infinity': ['width', 'calc(infinity * 1px)'],
  'ident()': ['view-transition-name', 'ident("a" 1)'],
  'calc-mix()': ['width', 'calc-mix(50%, 1px, 2px)'],
  'color-layers()': ['color', 'color-layers(red, blue)'],
  'linear() easing': ['transition-timing-function', 'linear(0, 0.5 20%, 1)'],
  'string in var concat content': ['content', '"a" attr(data-x) counter(c)'],
  'env()': ['width', 'env(safe-area-inset-top, 1px)'],
  'dashed function in value': ['width', '--foo(1)'],
  'stripes()': ['border-color', 'stripes(red 1fr, blue 1fr)'],
  'src()': ['background-image', 'src("a.png")'],
  'text-wrap balance': ['text-wrap', 'balance'],
  'box-shadow multi': ['box-shadow', '0 0 0 1px red, 0 0 0 2px blue'],
  'scroll-state container': ['container-type', 'scroll-state'],
  'counter() in calc?': ['width', 'calc(counter(c) * 1px)'],
  'background-image none list w/ var': ['background', 'var(--a), var(--b)'],
};
const selectors = [':has(a)', ':is(a)', '&', ':scope', ':nth-child(1 of .a)', ':heading', ':state(x)', ':open', '::picker(select)', '::details-content', ':host(:has(a))', '::scroll-marker', '::column', ':target-current', '::checkmark', ':nth-child(n of [style*="--l"])'];
const atRulesCss = `
@function --f(--a) { result: var(--a); }
@mixin --m() { color: red; }
@property --p { syntax: "<number>"; inherits: false; initial-value: 0 }
@scope (.a) to (.b) { p { color: red } }
@container (width > 1px) { p { color: red } }
@container style(--x: 1) { p { color: red } }
@container style(--x > 1) { p { color: red } }
@layer a { p { color: red } }
@starting-style { p { color: red } }
@supports (color: red) { p { color: red } }
@when media(width > 1px) { p { color: red } }
@custom-media --narrow (width < 30em);
@media (width > 1px) { p { color: red } }
@position-try --x { top: 0 }
@view-transition { navigation: auto }
@font-palette-values --x { font-family: a }
@counter-style x { system: cyclic; symbols: a }
@custom-selector :--h h1, h2;
@macro --x { color: red }
@env --foo: 1;
@nest-test { }
p { @apply --m; }
p { @apply --m(); }
p { & > a { color: red } }
`;
(async () => {
  const html = `<style id=s>${atRulesCss}</style><div id=t></div>`;
  const out = await withPage(html, p => p.evaluate(({ decl, selectors }) => {
    const r = { decl: {}, sel: {}, at: [], supportsFns: {} };
    for (const k in decl) r.decl[k] = CSS.supports(decl[k][0], decl[k][1]);
    for (const s of selectors) { try { r.sel[s] = CSS.supports(`selector(${s})`); } catch (e) { r.sel[s] = 'throw'; } }
    const sheet = document.getElementById('s').sheet;
    for (const rule of sheet.cssRules) r.at.push(rule.constructor.name + ' :: ' + rule.cssText.replace(/\s+/g, ' ').slice(0, 80));
    r.supportsFns['at-rule(@function)'] = CSS.supports('at-rule(@function)');
    r.supportsFns['at-rule(@mixin)'] = CSS.supports('at-rule(@mixin)');
    r.ua = navigator.userAgent;
    return r;
  }, { decl, selectors }));
  console.log(out.ua);
  for (const k in out.decl) console.log((out.decl[k] ? 'YES ' : 'no  ') + k);
  console.log('--- selectors'); for (const k in out.sel) console.log((out.sel[k] === true ? 'YES ' : 'no  ') + k);
  console.log('--- at-rules parsed into CSSOM'); out.at.forEach(a => console.log('  ' + a));
  console.log(out.supportsFns);
  await close();
})();
