// Probe 3: scoping details needed for golfing: nested function sees caller's locals? implicit stop positions? easing in gradients?
const { withPage, close } = require('./lib.cjs');
const tests = [];
const T = (label, fn, body, prop = '--o', attrs = '') => tests.push({ label, fn, body, prop, attrs });
T('callee sees caller-function local --c', '@function --a(--a){result:rgb(from var(--c) r g b/var(--a))}@function --g(--v){--c:hsl(0 0 calc(var(--v)*20% + 20%));result:linear-gradient(var(--c),--a(.5))}', 'background-image:--g(2)', 'background-image');
T('callee sees caller arg --v', '@function --a(--a){result:calc(var(--v) + var(--a))}@function --g(--v) returns <number>{result:--a(10)}', '--o:--g(2)');
T('callee local shadows element prop', '@function --g(--v) returns <number>{--n:5;result:calc(var(--n) + var(--v))}', '--n:100;--o:--g(2)');
T('function without parens params, zero args', '@function --z() returns <number>{result:calc(var(--n)*2)}', '--n:100;--o:--z()');
T('arg default referencing other arg', '@function --z(--a,--b:calc(var(--a)*2)) returns <number>{result:calc(var(--a) + var(--b))}', '--o:--z(3)');
T('arg containing commas via braces', '@function --z(--a,--b){result:var(--a)}', '--o:--z({1,2},3)');
T('arg with space-separated position', '@function --z(--a,--b){result:radial-gradient(at var(--b),red,blue)}', 'background-image:--z(1,16.67% 25%)', 'background-image');
T('gradient easing keyword (unshipped?)', '', 'background-image:linear-gradient(red, ease-in-out, blue)', 'background-image');
T('gradient steps()', '', 'background-image:linear-gradient(red, steps(4), blue)', 'background-image');
T('result uses if() on typed arg to pick image', '@function --z(--a <number>){result:if(style(--a > 1): linear-gradient(red,red); else: none)}', 'background-image:--z(2)', 'background-image');
T('function used in background shorthand w/ color after', '@function --z(--a){result:linear-gradient(var(--a),var(--a))}', 'background:--z(red),--z(blue)oklab(.5 0 0)', 'background');
T('if() to choose number of layers', '', '--k:2;background-image:if(style(--k: 1): linear-gradient(red,red); style(--k: 2): linear-gradient(red,red),linear-gradient(blue,blue); else: none)', 'background-image');
T('function result with trailing comma splice: var list + extra', '@function --z(--a){result:linear-gradient(var(--a),var(--a)),}', 'background-image:--z(red) linear-gradient(blue,blue)', 'background-image');
T('custom prop holding partial list "a," spliced', '', '--p:linear-gradient(red,red),;background-image:var(--p) linear-gradient(blue,blue)', 'background-image');
T('custom prop holding stop list spliced into gradient', '', '--s:red 10%,blue 20%;background-image:linear-gradient(var(--s),lime)', 'background-image');
T('function returning stop list', '@function --s(--c){result:var(--c),rgb(from var(--c) r g b/.5) 50%,#0000}', 'background-image:radial-gradient(--s(red))', 'background-image');
T('typed return <number> of 53-bit int', '@function --z(--a) returns <number>{result:mod(var(--a),1000)}', '--o:--z(9007199254740991)');
T('integer return rounding', '@function --z(--a) returns <integer>{result:calc(var(--a)/3)}', '--o:--z(8)');
T('style() query on @function-computed registered prop', '@property --q{syntax:"<number>";inherits:false;initial-value:0}', '--q:mod(7,4);--o:if(style(--q: 3): yes; else: no)');
T('style() eq on unregistered computed (token compare)', '', '--q:mod(7,4);--o:if(style(--q: 3): yes; else: no)');
T('style range on unregistered computed', '', '--q:mod(7,4);--o:if(style(--q >= 3): yes; else: no)');
T('style range eq on unregistered computed', '', '--q:mod(7,4);--o:if(style(--q = 3): yes; else: no)');
T('if() inline w/ attr typed range', '', '--o:if(style(attr(q type(<number>)) > 5): big; else: small)', '--o', 'q="42"');
T('nested if', '', '--x:1;--y:2;--o:if(style(--x: 1): if(style(--y: 2): a; else: b); else: c)');
T('color-mix chain as 4-entry LUT (clamp weights)', '', '--v:2;background-color:color-mix(in srgb, #f00 calc(clamp(0,1 - abs(var(--v) - 2),1)*100%), color-mix(in srgb, #0f0 calc(clamp(0,1 - abs(var(--v) - 1),1)*100%), #00f))', 'background-color');
(async () => {
  for (const t of tests) {
    const html = `<style>${t.fn}\n#t{${t.body}}</style><div style="--x:41"><i></i><i></i><div id=t ${t.attrs}></div></div>`;
    const got = await withPage(html, (p) => p.evaluate((prop) => getComputedStyle(document.getElementById('t')).getPropertyValue(prop), t.prop));
    console.log(`${t.label}\n    => ${JSON.stringify(got).slice(0, 260)}`);
  }
  await close();
})();
