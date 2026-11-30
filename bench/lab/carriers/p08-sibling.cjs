// Probe 8: children as render cells indexed by sibling-index(), payload inherited from parent attribute.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const N = 6004799503160661n;
  const css = `@property --o{syntax:"<number>";inherits:false;initial-value:99}
  .q{--n:attr(l type(*))}
  .q>*{--o:mod(round(down,var(--n)/pow(8,sibling-index() - 1)),8); --cnt:sibling-count()}
  .r>*{--o:mod(round(down,attr(l type(*))/pow(8,sibling-index() - 1)),8)}`;
  const kids = '<p>'.repeat(17);
  const got = await withPage(`<style>${css}</style><div class=q l="${N}">${kids}</div><div class=r l="${N}">${kids}</div>`, p => p.evaluate(() => ['.q', '.r'].map(s => [...document.querySelector(s).children].map(c => getComputedStyle(c).getPropertyValue('--o')))));
  const want = [...Array(17)].map((_, k) => String((N >> BigInt(3 * k)) & 7n));
  console.log('children count', got[0].length, 'inherited payload digits ok:', JSON.stringify(got[0]) === JSON.stringify(want), got[0].join(''));
  console.log('attr() on child reads child attr (expect all invalid=99):', got[1].slice(0, 3));
  await close();
})();
