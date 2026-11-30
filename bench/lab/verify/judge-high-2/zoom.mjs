import sharp from "/home/user/lquip/node_modules/sharp/dist/index.mjs";
const dir = "/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/";
const out = "/home/user/lquip/bench/lab/verify/judge-high-2/";
const jobs = [["high-corpus-1",0],["high-corpus-2",1],["high-corpus-2",3],["high-holdout-1",1],["high-holdout-1",4],["high-holdout-2",1],["high-holdout-2",3],["high-corpus-1",4],["high-corpus-2",0]];
const names = ["src","A","B","C","D","E","F","G","H","I","J","K","L","M","N","O"];
const Z = 3, T = 150;
for (const [s, r] of jobs) {
  const comps = [];
  for (let i = 0; i < 16; i++) {
    const buf = await sharp(dir + s + ".png").extract({left:i*T, top:22 + r*T, width:T, height:T}).resize(T*Z, T*Z, {kernel:"cubic"}).toBuffer();
    const col = i % 4, row = Math.floor(i/4);
    comps.push({input:buf, left:col*T*Z, top:row*(T*Z+30)+30});
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${T*Z}" height="30"><text x="10" y="22" font-size="22" font-family="sans-serif" fill="black">${names[i]}</text></svg>`);
    comps.push({input:svg, left:col*T*Z, top:row*(T*Z+30)});
  }
  await sharp({create:{width:4*T*Z, height:4*(T*Z+30), channels:3, background:"#fff"}}).composite(comps).jpeg({quality:92}).toFile(out + `zoom-${s}-r${r}.jpg`);
}
