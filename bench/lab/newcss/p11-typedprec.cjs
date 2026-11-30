// Probe 11: precision of numbers that pass THROUGH a typed boundary (registered @property, typed @function param / return).
const { withPage, close } = require('./lib.cjs');
(async () => {
  const vals = [999999, 1048575, 16777215, 2147483647, 4294967295, 1099511627777, 9007199254740991];
  const ways = {
    'untyped custom prop': (v) => [``, `--q:${v};z-index:mod(var(--q),1000)`],
    'untyped via calc()': (v) => [``, `--q:calc(${v} + 0);z-index:mod(var(--q),1000)`],
    '@property <number>': (v) => [`@property --q{syntax:"<number>";inherits:false;initial-value:0}`, `--q:${v};z-index:mod(var(--q),1000)`],
    '@property <number> calc': (v) => [`@property --q{syntax:"<number>";inherits:false;initial-value:0}`, `--q:calc(${v} + 0);z-index:mod(var(--q),1000)`],
    '@property <integer>': (v) => [`@property --q{syntax:"<integer>";inherits:false;initial-value:0}`, `--q:${v};z-index:mod(var(--q),1000)`],
    'fn untyped param+ret': (v) => [`@function --f(--x){result:var(--x)}`, `z-index:mod(--f(${v}),1000)`],
    'fn param <number>': (v) => [`@function --f(--x <number>){result:var(--x)}`, `z-index:mod(--f(${v}),1000)`],
    'fn param <integer>': (v) => [`@function --f(--x <integer>){result:var(--x)}`, `z-index:mod(--f(${v}),1000)`],
    'fn returns <number>': (v) => [`@function --f(--x) returns <number>{result:var(--x)}`, `z-index:mod(--f(${v}),1000)`],
    'fn returns <integer>': (v) => [`@function --f(--x) returns <integer>{result:var(--x)}`, `z-index:mod(--f(${v}),1000)`],
    'fn local var (untyped)': (v) => [`@function --f(--x){--y:calc(var(--x) + 0);result:var(--y)}`, `z-index:mod(--f(${v}),1000)`],
    'attr type(*)': (v) => [``, `z-index:mod(attr(q type(*)),1000)`],
    'attr type(<integer>)': (v) => [``, `z-index:mod(attr(q type(<integer>)),1000)`],
    'attr type(<number>)': (v) => [``, `z-index:mod(attr(q type(<number>)),1000)`],
  };
  console.log('way'.padEnd(26) + vals.map(v => String(v).padStart(18)).join(''));
  for (const [name, mk] of Object.entries(ways)) {
    let row = name.padEnd(26);
    for (const v of vals) {
      const [fn, body] = mk(v);
      const got = await withPage(`<style>${fn}#t{position:relative;${body}}</style><div id=t q="${v}"></div>`, p => p.evaluate(() => getComputedStyle(document.getElementById('t')).zIndex));
      row += (String(got) === String(v % 1000) ? 'exact' : `WRONG(${got})`).padStart(18);
    }
    console.log(row);
  }
  await close();
})();
