// Probe 16: free side-information — the <img>'s own width/height attributes read with typed attr() to pick a grid orientation.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const css = `@function --grid(){result:if(style(attr(width type(<number>)) > attr(height type(<number>))): landscape-3x2; style(attr(width type(<number>)) < attr(height type(<number>))): portrait-2x3; else: square)}
  img{--o:--grid();--ar:calc(attr(width type(<number>), 3)/attr(height type(<number>), 2));--opt:attr(b type(*), none)}
  @property --r{syntax:"<number>";inherits:false;initial-value:0} img{--r:var(--ar)}`;
  const html = `<style>${css}</style><img id=a width=640 height=480><img id=b width=480 height=640><img id=c width=500 height=500><img id=d>`;
  const got = await withPage(html, p => p.evaluate(() => ['a', 'b', 'c', 'd'].map(id => { const cs = getComputedStyle(document.getElementById(id)); return id + ': ' + cs.getPropertyValue('--o') + ' | aspect ' + cs.getPropertyValue('--r') + ' | optional attr b -> ' + cs.getPropertyValue('--opt'); })));
  console.log(got.join('\n'));
  await close();
})();
