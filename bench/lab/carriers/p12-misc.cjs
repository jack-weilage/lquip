// Probe 12: misc carriers — selector LUTs, free information in width/height, payload hidden in width's fraction,
// container style queries, typed attr on inherited children.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const css = `@property --o{syntax:"<number>";inherits:false;initial-value:99}
  @property --p{syntax:"<number>";inherits:false;initial-value:99}
  [l^="a"]{--o:0}[l^="b"]{--o:1}[l^="C"]{--o:2}
  [l$="x"]{--p:0}[l$="y"]{--p:1}
  .ar{--r:calc(attr(width type(<number>))/attr(height type(<number>)));--o:if(style(--r < 1):1;else:0);--p:round(var(--r)*100)}
  .fr{--w:attr(width type(*));--o:round((var(--w) - round(down,var(--w)))*1e6)}
  .fr2{--w:attr(height type(*));--o:mod(round(var(--w)*1e9),1000)}
  .cs{container-name:q}
  @container q style(--k: 3){.kid{--o:33}}
  .ci [l i]{}
  `;
  const body = `<img id=s1 l="bCy"><img id=s2 l="Cbx">
  <img id=ar1 class=ar width=800 height=1200><img id=ar2 class=ar width=1200 height=800>
  <img id=fr class=fr width="1200.123456" height="800" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="><img id=fr2 class=fr2 width="1200" height="800.000000123" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">
  <div class=cs style="--k:3"><i class=kid id=kid></i></div>`;
  const got = await withPage(`<style>${css}</style>${body}`, p => p.evaluate(() => Object.fromEntries(['s1', 's2', 'ar1', 'ar2', 'fr', 'fr2', 'kid'].map(id => { const el = document.getElementById(id); const cs = getComputedStyle(el); return [id, { o: cs.getPropertyValue('--o'), p: cs.getPropertyValue('--p'), w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }]; }))));
  console.log(got);
  await close();
})();
