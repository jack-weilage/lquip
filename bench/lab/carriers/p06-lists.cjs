// Probe 6: splitting comma lists without @function args; function call in markup; if()/style() lookups; attr precision by type.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const reg = (name, syn, init) => `@property ${name}{syntax:"${syn}";inherits:false;initial-value:${init}}`;
  const A = 1125899906842625n, B = 4503599627370497n, C = 9007199254740991n; // ascending, all odd, distinct top bits
  const top = n => String(n >> 50n);
  const tests = [
    ['min(list2) low bit', `l="${A},${C}"`, `--o:mod(min(attr(l type(*))),2)`, '1'],
    ['min(list2) top', `l="${A},${C}"`, `--o:round(down,min(attr(l type(*)))/${1n << 50n})`, top(A)],
    ['max(list2) top', `l="${A},${C}"`, `--o:round(down,max(attr(l type(*)))/${1n << 50n})`, top(C)],
    ['max(list2) low bit', `l="${A},${C - 1n}"`, `--o:mod(max(attr(l type(*))),2)`, '0'],
    ['clamp(list3) = middle top', `l="${A},${B},${C}"`, `--o:round(down,clamp(attr(l type(*)))/${1n << 50n})`, top(B)],
    ['clamp(list3) = middle low bit', `l="${A},${B - 1n},${C}"`, `--o:mod(clamp(attr(l type(*))),2)`, '0'],
    ['min(list3) top', `l="${A},${B},${C}"`, `--o:round(down,min(attr(l type(*)))/${1n << 50n})`, top(A)],
    ['max(list3) top', `l="${A},${B},${C}"`, `--o:round(down,max(attr(l type(*)))/${1n << 50n})`, top(C)],
    ['style var list: clamp(var(--l))', `style="--l:${A},${B},${C}"`, `--o:round(down,clamp(var(--l))/${1n << 50n})`, top(B)],
    ['function call in style attr', `style="--l:--nth2(11,22,33)"`, `--o:var(--l)`, '22'],
    ['function call in attr type(*)', `l="--nth2(11,22,33)"`, `--o:attr(l type(*))`, '22'],
    ['function call args from attr: --wrap', `l="11,22,33"`, `--o:--nth2(attr(l type(*)))`, '22 (expected fail)'],
    ['attr number 6 digits', `l="999999"`, `--o:mod(attr(l type(<number>)),2)`, '1'],
    ['attr number 7 digits', `l="9999999"`, `--o:mod(attr(l type(<number>)),2)`, '1'],
    ['attr raw 7 digits', `l="9999999"`, `--o:mod(attr(l type(*)),2)`, '1'],
    ['if(style()) lookup on raw ident', `style="--k:b"`, `--o:if(style(--k:a):10;style(--k:b):20;else:30)`, '20'],
    ['if(style()) lookup on attr ident', `l="b"`, `--k:attr(l type(*));--o:if(style(--k:a):10;style(--k:b):20;else:30)`, '20'],
    ['if(style(--n > ...)) range query', `style="--n:7"`, `--o:if(style(--n >= 5):1;else:0)`, '1'],
    ['if with computed number compare', `style="--n:9007199254740991"`, `--o:if(style(mod(var(--n),2) = 1):1;else:0)`, '1'],
    ['progress()', `style="--n:5"`, `--o:progress(var(--n),0,10)`, '0.5'],
    ['two-arg split via mod(list) ', `l="17,5"`, `--o:mod(attr(l type(*)))`, '2'],
    ['log-split: pow(list)', `l="2,10"`, `--o:pow(attr(l type(*)))`, '1024'],
    ['hypot list', `l="3,4"`, `--o:hypot(attr(l type(*)))`, '5'],
    ['space list via color(srgb) channels (float32?)', `l="16777217 3 5"`, `--c:color(from color(srgb attr(l type(*))) srgb calc(mod(r,2)) calc(g) calc(b))`, 'c: r=1 if float64'],
    ['space list via oklab channels', `l="1 16777217 5"`, `--c:oklab(from oklab(attr(l type(*))) calc(mod(a,2)) 0 0)`, 'c'],
    ['space list via color(srgb) 2^24-1', `l="16777215 3 5"`, `--c:color(from color(srgb attr(l type(*))) srgb calc(mod(r,2)) calc(mod(round(down,r/4096),16)/15) calc(b))`, 'r=1 g=1'],
  ];
  let css = reg('--o', '<number>', 99) + reg('--c', '<color>', 'red') + `@function --nth2(--a, --b, --c) { result: var(--b); }`;
  let body = '';
  tests.forEach((t, i) => { css += `.t${i}{${t[2]}}\n`; body += `<img class=t${i} ${t[1]}>\n`; });
  const got = await withPage(`<style>${css}</style>${body}`, p => p.evaluate(n => [...Array(n)].map((_, i) => { const cs = getComputedStyle(document.querySelector('.t' + i)); return 'o=' + cs.getPropertyValue('--o') + ' c=' + cs.getPropertyValue('--c'); }), tests.length));
  tests.forEach((t, i) => console.log(`${String(got[i]).padEnd(44)} want ${t[3].padEnd(8)} | ${t[0]}  {${t[2].slice(0, 90)}}`));
  await close();
})();
