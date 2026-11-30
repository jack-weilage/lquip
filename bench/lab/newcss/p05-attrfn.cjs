// Probe 5: attr() inside @function bodies and args.
const { withPage, close } = require('./lib.cjs');
const tests = [];
const T = (label, fn, body, prop = '--o', attrs = 'q="697011"') => tests.push({ label, fn, body, prop, attrs });
T('attr in function body, returns <number>', '@function --b(--d,--m:4) returns <number>{result:mod(round(down,attr(q number)/var(--d)),var(--m))}', '--o:--b(256)');
T('attr in function body untyped -> z-index', '@function --b(--d,--m:4){result:mod(round(down,attr(q number)/var(--d)),var(--m))}', 'z-index:--b(256)', 'z-index');
T('attr in function body untyped, divisor 1 m 8', '@function --b(--d,--m:4){result:mod(round(down,attr(q number)/var(--d)),var(--m))}', 'z-index:--b(1,8)', 'z-index');
T('attr in body, nested function call in oklab', '@function --b(--d,--m:4){result:mod(round(down,attr(q number)/var(--d)),var(--m))}', 'background-color:oklab(calc(--b(64)*.2 + .2) calc(--b(8,8)*.0875 - .35) calc(--b(1,8)*.0875 - .2625))', 'background-color');
T('var version in oklab', '@function --b(--d,--m:4){result:mod(round(down,var(--n)/var(--d)),var(--m))}', '--n:697011;background-color:oklab(calc(--b(64)*.2 + .2) calc(--b(8,8)*.0875 - .35) calc(--b(1,8)*.0875 - .2625))', 'background-color');
T('attr passed as arg', '@function --b(--n,--d,--m:4){result:mod(round(down,var(--n)/var(--d)),var(--m))}', 'z-index:--b(attr(q number),256)', 'z-index');
T('attr via element custom prop then function', '@function --b(--d,--m:4){result:mod(round(down,var(--n)/var(--d)),var(--m))}', '--n:attr(q number);z-index:--b(256)', 'z-index');
T('attr in nested function (2 levels)', '@function --b(--d,--m:4){result:mod(round(down,attr(q number)/var(--d)),var(--m))}@function --a(--a){result:hsl(0 0 calc(--b(var(--d))*20% + 20%)/var(--a))}@function --g(--d){result:linear-gradient(--a(1),--a(.5))}', 'background-image:--g(256)', 'background-image');
T('var in nested function (2 levels)', '@function --b(--d,--m:4){result:mod(round(down,var(--n)/var(--d)),var(--m))}@function --a(--a){result:hsl(0 0 calc(--b(var(--d))*20% + 20%)/var(--a))}@function --g(--d){result:linear-gradient(--a(1),--a(.5))}', '--n:697011;background-image:--g(256)', 'background-image');
(async () => {
  for (const t of tests) {
    const html = `<style>${t.fn}\n#t{${t.body}}</style><div id=t ${t.attrs} style="position:relative"></div>`;
    const got = await withPage(html, (p) => p.evaluate((prop) => getComputedStyle(document.getElementById('t')).getPropertyValue(prop), t.prop));
    console.log(`${t.label}\n    => ${JSON.stringify(got).slice(0, 260)}`);
  }
  console.log('expect: (697011>>8)&3 =', (697011 >> 8) & 3, ' &7 =', 697011 & 7, ' >>3&7 =', (697011 >> 3) & 7, ' >>6&3 =', (697011 >> 6) & 3);
  await close();
})();
