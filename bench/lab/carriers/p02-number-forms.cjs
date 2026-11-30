// Probe 2: number literal forms & where precision is lost.
const { withPage, close } = require('./lib.cjs');
(async () => {
  const reg = (name, syn, init) => `@property ${name}{syntax:"${syn}";inherits:false;initial-value:${init}}`;
  const cases = [
    // [label, style value for --n, css expr for --o (registered <number>), expected]
    ['sci 1e15+1 low bit', '1000000000000001', 'mod(var(--n),2)', '1'],
    ['sci literal 9.007199254740991e15 low bit', '9.007199254740991e15', 'mod(var(--n),2)', '1'],
    ['sci literal 9007199254740991e0', '9007199254740991e0', 'mod(var(--n),2)', '1'],
    ['negative -9007199254740991 low bit (mod sign of divisor => positive)', '-9007199254740991', 'mod(var(--n),2)', '1'],
    ['negative -5 mod 4 (floored)', '-5', 'mod(var(--n),4)', '3'],
    ['negative -5 rem 4', '-5', 'rem(var(--n),4)', '-1'],
    ['fraction .5 *2', '.5', 'calc(var(--n)*2)', '1'],
    ['fraction .1234567890123456 digit16', '.1234567890123456', 'mod(round(down,var(--n)*1e16),10)', '6'],
    ['fraction .1234567890123456 digit15', '.1234567890123456', 'mod(round(down,var(--n)*1e15),10)', '5'],
    ['fraction .123456789012345 digit 15', '.123456789012345', 'mod(round(var(--n)*1e15),10)', '5'],
    ['fraction binary: 9007199254740991/2^53 exact? low bit', 'calc(9007199254740991/9007199254740992)', 'mod(round(var(--n)*9007199254740992),2)', '1'],
    ['2^53-1 via pow', '9007199254740991', 'calc(var(--n) - pow(2,53) + 2)', '1'],
    ['big 1e308 *0', '1e308', 'calc(var(--n)/1e308)', '1'],
    ['+ sign', '+7', 'calc(var(--n))', '7'],
    ['leading zeros 007', '007', 'calc(var(--n))', '7'],
    ['int overflow in <integer> out', '4294967297', 'mod(var(--n),4294967296)', '1'],
    ['round(down) of N/3^k: N=3^33-1 digit 32', (3n**33n-1n).toString(), `mod(round(down,var(--n)/${3n**32n}),3)`, '2'],
    ['round(down) of N/3^k: N=3^33 digit 32 -> 0', (3n**33n).toString(), `mod(round(down,var(--n)/${3n**32n}),3)`, '0'],
    ['round(down) of N/10^15 N=9e15+..', '9007199254740991', `round(down,var(--n)/1000000000000000)`, '9'],
    ['digit10 k=7 of 9007199254740991', '9007199254740991', `mod(round(down,var(--n)/10000000),10)`, '5'],
    ['digit7', (7n**18n - 1n).toString(), `mod(round(down,var(--n)/${7n**17n}),7)`, '6'],
  ];
  let css = reg('--o', '<number>', 99) + reg('--oi', '<integer>', 99);
  let body = '';
  cases.forEach((c, i) => { css += `#c${i}{--o:${c[2]};--oi:${c[2]}}`; body += `<div id=c${i} style="--n:${c[1]}"></div>`; });
  const got = await withPage(`<style>${css}</style>${body}`, p => p.evaluate(n => [...Array(n)].map((_, i) => { const cs = getComputedStyle(document.getElementById('c' + i)); return [cs.getPropertyValue('--o'), cs.getPropertyValue('--oi')]; }), cases.length));
  cases.forEach((c, i) => console.log(`${got[i][0] === c[3] ? 'OK  ' : 'DIFF'} ${c[0]} => <number>:${got[i][0]} <integer>:${got[i][1]} (want ${c[3]})`));

  // How do registered <number> custom props serialize / store big values? (explains failure of registered --n)
  const html = `<style>${reg('--r', '<number>', 0)}${reg('--ri', '<integer>', 0)}${reg('--rl','<length>','0px')}${reg('--rp','<percentage>','0%')}${reg('--ra','<angle>','0deg')}
   #t{--r:var(--n);--ri:var(--n);--rl:calc(var(--n)*1px);--rp:calc(var(--n)*1%);--ra:calc(var(--n)*1deg);--chain:var(--r)}</style><div id=t style="--n:1048575"></div><div id=u style="--n:123456789"></div>`;
  console.log(await withPage(html, p => p.evaluate(() => ['t','u'].map(id=>{ const cs = getComputedStyle(document.getElementById(id)); return ['--r', '--ri', '--rl', '--rp', '--ra','--chain'].map(k => k + '=' + cs.getPropertyValue(k)).join(' '); }))));
  await close();
})();
