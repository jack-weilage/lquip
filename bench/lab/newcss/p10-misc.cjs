// Probe 10: argument spreading, cross-fade extrapolation, typed list params, style() on attr, misc.
const { withPage, close } = require('./lib.cjs');
const tests = [];
const T = (label, fn, body, prop = '--o', attrs = '') => tests.push({ label, fn, body, prop, attrs });
const W = '@function --w(--k <number>,--a,--b,--c){result:if(style(--k:0):var(--a);style(--k:1):var(--b);else:var(--c))}';
T('var list as args (no spread)', W, '--l:10,20,30;--o:--w(1,var(--l))');
T('var list as args with spread ...', W, '--l:10,20,30;--o:--w(1,var(--l)...)');
T('list param typed <number>#', '@function --s(--l <number>#){result:var(--l)}', '--o:--s({1,2,3})');
T('if() inside calc', '', '--k:1;z-index:calc(10 * if(style(--k:1): 5; else: 7))', 'z-index');
T('cross-fade 150% (extrapolate?)', '', 'background-image:-webkit-cross-fade(image(#444),image(#888),150%)', 'background-image');
T('cross-fade -50%', '', 'background-image:-webkit-cross-fade(image(#444),image(#888),-50%)', 'background-image');
T('cross-fade number 0.3', '', 'background-image:-webkit-cross-fade(image(#444),image(#888),.3)', 'background-image');
T('image-set w/ type() gradient', '', 'background-image:image-set(linear-gradient(red,blue) 1x)', 'background-image');
T('typed param <color>, mix', '@function --m(--a <color>,--b <color>,--t <number>) returns <color>{result:color-mix(in oklab,var(--a),var(--b) calc(var(--t)*100%))}', 'background-color:--m(#000,#fff,.25)', 'background-color');
T('oklab() out-of-gamut clipped how', '', 'background-color:oklab(.8 .2625 .35)', 'background-color');
T('@property-registered number resolves mod()', '@property --q{syntax:"<number>";inherits:false;initial-value:0}', '--q:mod(round(down,697011/256),4);--o:var(--q)');
T('@property <integer> rounds', '@property --q{syntax:"<integer>";inherits:false;initial-value:0}', '--q:calc(697011/256);--o:var(--q)');
T('registered prop precision 2^40+1', '@property --q{syntax:"<number>";inherits:false;initial-value:0}', '--q:calc(1099511627777 + 0);--o:var(--q)');
T('function returns <number> precision 2^40+1 passes on exactly?', '@function --id(--x) returns <number>{result:calc(var(--x) + 0)}', 'z-index:mod(--id(1099511627777),1000)', 'z-index');
T('registered prop precision passes on exactly? (computed, not serialised)', '@property --q{syntax:"<number>";inherits:false;initial-value:0}', '--q:calc(1099511627777 + 0);z-index:mod(var(--q),1000)', 'z-index');
T('style() with attr substitution', '', '--o:if(style(--x: attr(q type(<integer>))): eq; else: ne)', '--o', 'q="41"');
T('round(up,x) no step (new syntax)', '', 'z-index:round(down, 7.9)', 'z-index');
T('trunc-like: round(to-zero,-7.9)', '', 'z-index:round(to-zero, -7.9)', 'z-index');
T('integer-typed context implicit rounding: z-index:calc(7.6)', '', 'z-index:calc(7.6)', 'z-index');
T('@function returns <integer> floor? calc(7.6)', '@function --i(--x) returns <integer>{result:calc(var(--x))}', '--o:--i(7.6)');
T('@function returns <integer> of 7.4', '@function --i(--x) returns <integer>{result:calc(var(--x))}', '--o:--i(7.4)');
T('bit via integer rounding: round-nearest trick ((n - d/2)/d)', '@function --i(--x) returns <integer>{result:calc(var(--x) - .5)}', '--o:--i(7.6) --i(7) --i(8)');
T('sign()-based bit test', '', 'z-index:calc(sign(mod(697011, 512) - 255.5)/2 + .5)', 'z-index');
T('random(--k, 0, 1) named caching', '', 'z-index:round(random(--k, 0, 100))', 'z-index');
T('random(fixed .3, 0, 100)', '', 'z-index:round(random(fixed .3, 0, 100))', 'z-index');
T('counter in content', '', 'counter-reset:c 5;--o:counter(c)');
T('env() custom', '', '--o:env(preferred-text-scale, 9)');
T('light-dark', '', 'color-scheme:dark;background-color:light-dark(#fff,#000)', 'background-color');
T('contrast-color', '', 'background-color:contrast-color(#222)', 'background-color');
T('var() fallback chain w/ guaranteed-invalid (missing attr -> default)', '', '--o:attr(nope type(<number>), 123)');
(async () => {
  for (const t of tests) {
    const html = `<style>${t.fn}\n#t{${t.body}}</style><div style="--x:41"><i></i><i></i><div id=t ${t.attrs} style="position:relative"></div></div>`;
    const got = await withPage(html, (p) => p.evaluate((prop) => getComputedStyle(document.getElementById('t')).getPropertyValue(prop), t.prop));
    console.log(`${t.label}\n    => ${JSON.stringify(got).slice(0, 260)}`);
  }
  await close();
})();
