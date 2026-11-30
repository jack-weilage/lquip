// Probe 8: "loops by repetition" — can nested (non-recursive) @functions generate N background layers from O(log N) CSS text?
// Also: limits (how many layers / how deep), and timing.
const { withPage, close } = require('./lib.cjs');
(async () => {
  // --c(i): one cell layer for index i on a W-wide grid; --d1(i) = cells i,i+1; --d2(i) = d1(i),d1(i+2); ...
  const mk = (levels, W, H) => {
    let css = `@function --c(--i){result:image(hsl(calc(var(--i)*${360 / (W * H)}) 90% 50%)) calc(mod(var(--i),${W})*100%/${W - 1}) calc(round(down,var(--i)/${W})*100%/${H - 1})/calc(100%/${W}) calc(100%/${H}) no-repeat}`;
    let prev = '--c';
    for (let l = 1; l <= levels; l++) {
      css += `@function --d${l}(--i){result:${prev}(var(--i)),${prev}(calc(var(--i) + ${2 ** (l - 1)}))}`;
      prev = `--d${l}`;
    }
    return css + `#t{width:512px;height:512px;background:${prev}(0)}`;
  };
  for (const [levels, W, H] of [[3, 4, 2], [6, 8, 8], [8, 16, 16], [10, 32, 32], [12, 64, 64], [14, 128, 128]]) {
    const css = mk(levels, W, H);
    const t0 = Date.now();
    const r = await withPage(`<style>${css}</style><div id=t></div>`, async (p) => {
      const n = await p.evaluate(() => { const b = getComputedStyle(document.getElementById('t')).backgroundImage; return b === 'none' ? 0 : b.split('image(').length - 1; });
      const t1 = Date.now();
      const shot = await p.screenshot({ clip: { x: 8, y: 8, width: 512, height: 512 } });
      return { n, shotMs: Date.now() - t1, bytes: shot.length };
    }, { width: 600, height: 600 });
    console.log(`levels ${levels}: want ${2 ** levels} layers, got ${r.n}; css ${css.length}B; total ${Date.now() - t0}ms (screenshot ${r.shotMs}ms)`);
  }
  // depth limit: chain of non-recursive calls f1 -> f2 -> ... -> fK
  for (const K of [8, 32, 100, 400, 1000]) {
    let css = `@function --f0(--x) returns <number>{result:var(--x)}`;
    for (let k = 1; k <= K; k++) css += `@function --f${k}(--x) returns <number>{result:calc(1 + --f${k - 1}(var(--x)))}`;
    const got = await withPage(`<style>${css}#t{z-index:--f${K}(0);position:relative}</style><div id=t></div>`, p => p.evaluate(() => getComputedStyle(document.getElementById('t')).zIndex));
    console.log(`call depth ${K}: z-index = ${got}`);
  }
  // quadratic variant: row function × column list (what a hand-written 8x6 decoder would use)
  const W = 8, H = 6;
  const row = `@function --r(--y){result:${Array.from({ length: W }, (_, x) => `--c(${x},var(--y))`).join(',')}}`;
  const cell = `@function --c(--x,--y){result:image(hsl(calc((var(--y)*${W} + var(--x))*7.5) 90% 50%)) calc(var(--x)*100%/${W - 1}) calc(var(--y)*100%/${H - 1})/calc(100%/${W}) calc(100%/${H}) no-repeat}`;
  const css2 = cell + row + `#t{width:480px;height:360px;background:${Array.from({ length: H }, (_, y) => `--r(${y})`).join(',')}}`;
  const n2 = await withPage(`<style>${css2}</style><div id=t></div>`, p => p.evaluate(() => getComputedStyle(document.getElementById('t')).backgroundImage.split('image(').length - 1));
  console.log(`row×col 8x6: ${n2} layers from ${css2.length}B of CSS`);
  await close();
})();
