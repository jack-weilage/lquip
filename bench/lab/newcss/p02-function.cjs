// Probe 2: what @function / if() / attr() / inherit() / sibling-index() actually compute to.
const { withPage, close } = require('./lib.cjs');
const tests = []; // [label, css-for-#t, property-to-read, extra html attrs]
const T = (label, fn, body, prop = '--o', attrs = '') => tests.push({ label, fn, body, prop, attrs });
// --- bit extraction
T('bits(n,shift,width) untyped', '@function --b(--n,--s,--w){result:mod(round(down,var(--n)/pow(2,var(--s))),pow(2,var(--w)))}', '--n:697011;--o:--b(var(--n),8,2)');
T('bits typed returns <integer>', '@function --b(--n,--s,--w) returns <integer>{result:mod(round(down,var(--n)/pow(2,var(--s))),pow(2,var(--w)))}', '--n:697011;--o:--b(var(--n),8,2)');
T('bits typed returns <number>', '@function --b(--n,--s,--w) returns <number>{result:mod(round(down,var(--n)/pow(2,var(--s))),pow(2,var(--w)))}', '--n:697011;--o:--b(var(--n),8,2)');
T('function reads caller custom property (dynamic scope)', '@function --b(--s,--w) returns <number>{result:mod(round(down,var(--n)/pow(2,var(--s))),pow(2,var(--w)))}', '--n:697011;--o:--b(8,2)');
T('function reads caller prop + default arg', '@function --b(--s,--w:4) returns <number>{result:mod(round(down,var(--n)/var(--s)),var(--w))}', '--n:697011;--o:--b(256)');
T('local variables', '@function --f(--x){--y:calc(var(--x)*2);--z:calc(var(--y)+1);result:var(--z)}', '--o:--f(5)');
T('typed param <number> forces calc resolution of return', '@function --f(--x <number>) returns <number>{result:calc(var(--x)*2 + 1)}', '--o:--f(5)');
T('returns <color>', '@function --g(--v) returns <color>{result:hsl(0 0% calc(var(--v)/3*60% + 20%))}', '--o:--g(2)');
T('color used in real property', '@function --g(--v) returns <color>{result:hsl(0 0% calc(var(--v)/3*60% + 20%))}', 'background-color:--g(2)', 'background-color');
// --- can a function return an image / list of images?
T('returns one image (untyped) -> background-image', '@function --r(--c){result:radial-gradient(var(--c),#0000)}', 'background-image:--r(red)', 'background-image');
T('returns <image> typed', '@function --r(--c) returns <image>{result:radial-gradient(var(--c),#0000)}', 'background-image:--r(red)', 'background-image');
T('returns comma list of 2 images (untyped)', '@function --r(--c){result:radial-gradient(var(--c),#0000),linear-gradient(blue,blue)}', 'background-image:--r(red)', 'background-image');
T('returns <image># typed', '@function --r(--c) returns <image>#{result:radial-gradient(var(--c),#0000),linear-gradient(blue,blue)}', 'background-image:--r(red)', 'background-image');
T('function call inside list alongside others', '@function --r(--c){result:radial-gradient(var(--c),#0000)}', 'background-image:--r(red),--r(blue),--r(lime)', 'background-image');
T('function returns whole background shorthand layers', '@function --r(--c){result:radial-gradient(var(--c),#0000) 0 0/50% 50% no-repeat, var(--c)}', 'background:--r(red)', 'background-image');
// --- recursion
T('direct recursion (count down via if)', '@function --rec(--n){result:if(style(--n: 0): 0; else: calc(1 + --rec(calc(var(--n) - 1))))}', '--o:--rec(3)');
T('typed recursion w/ if style range', '@function --rec(--n <number>) returns <number>{result:if(style(--n > 0): calc(1 + --rec(calc(var(--n) - 1))); else: 0)}', '--o:--rec(3)');
T('recursion building list', '@function --rep(--n <number>){result:if(style(--n > 0): linear-gradient(red,red), --rep(calc(var(--n) - 1)); else: linear-gradient(blue,blue))}', 'background-image:--rep(3)', 'background-image');
T('mutual: f calls g (non-cyclic nesting depth 3)', '@function --a(--x){result:--b2(calc(var(--x)+1))}@function --b2(--x){result:--c(calc(var(--x)*2))}@function --c(--x){result:calc(var(--x)+100)}', '--o:--a(1)');
// --- conditionals inside functions
T('@media inside @function', '@function --f(){result:1;@media (width > 100px){result:2}}', '--o:--f()');
T('@container style inside @function? (parse)', '@function --f(--x){result:1;@container style(--x: 5){result:2}}', '--o:--f(5)');
T('@supports inside @function', '@function --f(){result:1;@supports (color:red){result:2}}', '--o:--f()');
T('if() style() equality on arg', '@function --f(--x){result:if(style(--x: 0): a; style(--x: 1): b; style(--x: 2): c; else: z)}', '--o:--f(2)');
T('if() style() equality needs typed? computed mod', '@function --f(--x <number>){result:if(style(--x: 0): a; style(--x: 1): b; style(--x: 2): c; else: z)}', '--o:--f(mod(5,3))');
T('if() style() equality untyped computed mod', '@function --f(--x){result:if(style(--x: 0): a; style(--x: 1): b; style(--x: 2): c; else: z)}', '--o:--f(mod(5,3))');
T('if() range style(--x >= 2)', '', '--x:5;--o:if(style(--x >= 2): big; else: small)');
T('if() range comparing two props', '', '--x:5;--y:3;--o:if(style(--x > --y): big; else: small)');
T('if() range w/ calc', '', '--x:5;--o:if(style(calc(var(--x) * 2) > 9): big; else: small)');
T('if() range with mod()', '', '--x:697011;--o:if(style(mod(var(--x), 4) = 3): three; else: other)');
T('if() and/or/not', '', '--x:5;--o:if(style((--x > 2) and (--x < 9)): mid; else: out)');
T('if() LUT returning color into real prop', '', '--x:2;background-color:if(style(--x: 0): #111; style(--x: 1): #555; style(--x: 2): #aaa; else: #eee)', 'background-color');
// --- attr()
T('attr typed number into custom prop', '', '--o:attr(data-n type(<number>))', '--o', 'data-n="697011"');
T('attr typed number into calc in real prop', '', 'width:calc(mod(attr(data-n type(<number>)),100) * 1px)', 'width', 'data-n="697011"');
T('attr number keyword', '', 'width:calc(mod(attr(data-n number),100) * 1px)', 'width', 'data-n="697011"');
T('attr typed <color> hex without #?', '', 'background-color:attr(data-c type(<color>), red)', 'background-color', 'data-c="0af"');
T('attr typed <color> hex with #', '', 'background-color:attr(data-c type(<color>), red)', 'background-color', 'data-c="#0af"');
T('attr type(<color>+) list', '', '--o:attr(data-c type(<color>+))', '--o', 'data-c="#0af #f00 #123"');
T('attr type(<number>+) list', '', '--o:attr(data-c type(<number>+))', '--o', 'data-c="1 2 3"');
T('attr type(<number>#) comma list', '', '--o:attr(data-c type(<number>#))', '--o', 'data-c="1,2,3"');
T('attr type(*) arbitrary tokens', '', '--o:attr(data-c type(*))', '--o', 'data-c="1,2,red #abc"');
T('attr type(*) as function args (list split)', '@function --second(--a,--b,--c){result:var(--b)}', '--o:--second(attr(data-c type(*)))', '--o', 'data-c="1,2,3"');
T('attr type(<image>)?', '', 'background-image:attr(data-c type(<image>))', 'background-image', 'data-c="linear-gradient(red,blue)"');
T('attr type(*) image into background-image', '', 'background-image:attr(data-c type(*))', 'background-image', 'data-c="linear-gradient(red,blue)"');
T('attr type(*) url blocked?', '', 'background-image:attr(data-c type(*))', 'background-image', 'data-c="url(https://example.com/a.png)"');
T('attr from non-data attribute (width)', '', '--o:attr(width type(<number>))', '--o', 'width="640"');
T('attr from nonstandard attribute name', '', '--o:attr(q type(<number>))', '--o', 'q="42"');
T('attr of alt / title string -> typed', '', '--o:attr(title type(<number>))', '--o', 'title="42"');
T('attr hex number 0x?', '', '--o:attr(q type(<number>),bad)', '--o', 'q="0xff"');
T('attr sci number 1e5', '', '--o:attr(q type(<number>),bad)', '--o', 'q="1e5"');
T('attr unit suffix "%"', '', 'width:attr(q %, 7px)', 'width', 'q="50"');
T('attr deg unit', '', 'rotate:attr(q deg, 7deg)', 'rotate', 'q="45"');
// --- inherit()
T('inherit() resolves parent value', '', '--x:calc(inherit(--x, 0) + 1);--o:var(--x)', '--o');
// --- sibling-index
T('sibling-index() in custom prop (unregistered)', '', '--o:sibling-index()');
T('sibling-index() calc in width', '', 'width:calc(sibling-index() * 10px)', 'width');
T('sibling-index in function arg', '@function --f(--x <number>) returns <number>{result:calc(var(--x)*2)}', '--o:--f(sibling-index())');
// --- misc math
T('progress()', '', '--o:progress(7, 0, 10)');
T('progress() clamps?', '', 'opacity:progress(17, 0, 10)', 'opacity');
T('round to-zero / log base 2 bit tricks', '', 'z-index:round(down, log(697011, 2))', 'z-index');
T('rem vs mod negative', '', 'z-index:calc(mod(-7, 4) * 10 + rem(-7, 4))', 'z-index');
T('random() fixed per element?', '', 'z-index:round(random(0, 100))', 'z-index');
T('calc-size', '', 'width:calc-size(auto, size * 0.5)', 'width');
T('color-mix as LUT interpolation (oklab)', '', 'background-color:color-mix(in oklab, #000 calc(2/3*100%), #fff)', 'background-color');
T('color-mix with var percentage', '', '--p:2;background-color:color-mix(in srgb, #000 calc(var(--p)/3*100%), #fff)', 'background-color');
T('relative color channel math', '', 'background-color:oklab(from #808080 calc(l + .1) a b)', 'background-color');
T('rgb(from) with alpha calc', '', '--c:#808080;background-color:rgb(from var(--c) r g b / calc(alpha * .5))', 'background-color');
T('hex color built from tokens? #var fails', '', '--h:0af;background-color:#var(--h)', 'background-color');
T('color() with numbers > 1e6 mod math', '', 'background-color:rgb(mod(16777215,256) mod(round(down,11259375/256),256) mod(round(down,11259375/65536),256))', 'background-color');
T('integer precision 2^53 mod', '', 'z-index:mod(9007199254740991, 1000)', 'z-index');
T('integer precision 2^31 in custom-prop number', '', 'z-index:mod(round(down, 4294967295 / 65536), 1000)', 'z-index');
(async () => {
  for (const t of tests) {
    const html = `<style>${t.fn}\n#t{${t.body}}</style><div style="--x:41"><i></i><i></i><div id=t ${t.attrs} style="position:relative"></div></div>`;
    const got = await withPage(html, (p, errors) => p.evaluate((prop) => getComputedStyle(document.getElementById('t')).getPropertyValue(prop), t.prop));
    console.log(`${t.label}\n    => ${JSON.stringify(got).slice(0, 200)}`);
  }
  await close();
})();
