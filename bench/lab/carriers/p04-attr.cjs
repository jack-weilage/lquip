// Probe 4: typed attr() as a carrier.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const reg = (name, syn, init) => `@property ${name}{syntax:"${syn}";inherits:false;initial-value:${init}}`;
  const N = 9007199254740991n;
  const tests = [
    // [label, attrs, decl for --o (number) or --c (color), prop, want]
    ['data-l number low bit 53b', `data-l="${N}"`, `--o:mod(attr(data-l type(<number>)),2)`, '--o', '1'],
    ['data-l number top3', `data-l="${N}"`, `--o:round(down,attr(data-l type(<number>))/${1n<<50n})`, '--o', '7'],
    ['data-l number bit 26', `data-l="${N - (1n<<26n)}"`, `--o:mod(round(down,attr(data-l type(<number>))/${1n<<26n}),2)`, '--o', '0'],
    ['data-l integer low bit 53b', `data-l="${N}"`, `--o:mod(attr(data-l type(<integer>)),2)`, '--o', '1'],
    ['data-l integer 2^31+1', `data-l="2147483649"`, `--o:mod(attr(data-l type(<integer>)),2)`, '--o', '1'],
    ['raw type(*) low bit 53b', `data-l="${N}"`, `--o:mod(attr(data-l type(*)),2)`, '--o', '1'],
    ['via intermediate unregistered --v', `data-l="${N}"`, `--v:attr(data-l type(<number>));--o:mod(var(--v),2)`, '--o', '1'],
    ['via intermediate unregistered --v type(*)', `data-l="${N}"`, `--v:attr(data-l type(*));--o:mod(var(--v),2)`, '--o', '1'],
    ['short attr name l', `l="${N}"`, `--o:mod(attr(l type(<number>)),2)`, '--o', '1'],
    ['unquoted', `l=${N}`, `--o:mod(attr(l type(<number>)),2)`, '--o', '1'],
    ['negative', `l=-5`, `--o:mod(attr(l type(<number>)),4)`, '--o', '3'],
    ['color hex8', `l="#89abcdef"`, `--c:attr(l type(<color>))`, '--c', '?'],
    ['color hex no hash? ', `l="89abcdef"`, `--c:attr(l type(<color>), blue)`, '--c', '?'],
    ['color hex unquoted #abc', `l=#abc`, `--c:attr(l type(<color>), blue)`, '--c', '?'],
    ['hash prepended via raw? #attr', `l="abc"`, `--c:#attr(l type(*))`, '--c', '?'],
    ['color list <color>+ first via gradient', `l="#f00 #0f0"`, `--g:attr(l type(<color>+));--c:var(--g)`, '--g', '?'],
    ['raw list into rgb()', `l="12,34,56"`, `--c:rgb(attr(l type(*)))`, '--c', '?'],
    ['raw list into color(srgb)', `l=".1 .2 .3"`, `--c:color(srgb attr(l type(*)))`, '--c', '?'],
    ['attr(width) number', `width="1200" height="800"`, `--o:calc(attr(width type(<number>))/attr(height type(<number>)))`, '--o', '1.5'],
    ['number with unit attr px', `l="42"`, `--o:calc(attr(l px)/1px)`, '--o', '42'],
    ['string attr default (no type) in calc', `l="42"`, `--o:calc(attr(l)*1)`, '--o', 'invalid(99)'],
    ['two numbers typed <number>+ into nth? (expect fail)', `l="1 2"`, `--o:calc(attr(l type(<number>+)))`, '--o', 'invalid'],
    ['uppercase hex', `l="#ABCDEF"`, `--c:attr(l type(<color>))`, '--c', '?'],
    ['class attr as number', `class="77"`, `--o:calc(attr(class type(<number>)))`, '--o', '77'],
    ['id attr as number', `id="x" title="5"`, `--o:calc(attr(title type(<number>)))`, '--o', '5'],
  ];
  let css = reg('--o', '<number>', 99) + reg('--c', '<color>', 'red');
  let body = '';
  tests.forEach((t, i) => { css += `.t${i}{${t[2]}}\n`; body += `<img data-i=${i} ${t[1].includes('class=') ? t[1].replace('class="', `class="t${i} `) : `class=t${i} ` + t[1]}>\n`; });
  // class test needs special handling: number attr with extra class breaks; do separately
  const got = await withPage(`<style>${css}</style>${body}`, p => p.evaluate(ts => ts.map((t, i) => { const el = document.querySelector(`[data-i="${i}"]`); return getComputedStyle(el).getPropertyValue(t[3]); }), tests));
  tests.forEach((t, i) => console.log(`${String(got[i]).padEnd(28)} want ${t[4].padEnd(12)} | ${t[0]}  {${t[2]}}  <img ${t[1]}>`));
  await close();
})();
