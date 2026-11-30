// Probe 6: numeric precision of typed attr() forms. Finding: attr(x number) / type(<number>) round to 6 significant digits.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const vals = ['1048575', '999999', '1000001', '12345678', '16777217', '9007199254740991', '0.1234567', '123456.7'];
  const forms = { 'number': 'attr(q number)', 'type(<number>)': 'attr(q type(<number>))', 'type(<integer>)': 'attr(q type(<integer>))', 'type(*)': 'attr(q type(*))', 'px': 'attr(q px)', 'type(<length>) w/ px in attr': null };
  for (const v of vals) {
    const row = [];
    for (const [name, f] of Object.entries(forms)) {
      if (!f) continue;
      const expr = name === 'px' ? `calc(${f} / 1px)` : f;
      const html = `<style>@property --r{syntax:"<number>";inherits:false;initial-value:-1}#t{--r:calc(${expr} - ${Math.floor(Number(v))});--raw:${f}}</style><div id=t q="${v}"></div>`;
      const got = await withPage(html, p => p.evaluate(() => { const cs = getComputedStyle(document.getElementById('t')); return cs.getPropertyValue('--raw') + ' | minus floor: ' + cs.getPropertyValue('--r'); }));
      row.push(`${name}: ${got}`);
    }
    console.log(v + '\n   ' + row.join('\n   '));
  }
  await close();
})();
