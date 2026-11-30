import sharp from "/home/user/lquip/node_modules/sharp/dist/index.mjs";
const dir = "/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/";
const out = "/home/user/lquip/bench/lab/verify/judge-high-1/";
const sheets = ["high-corpus-1","high-corpus-2","high-holdout-1","high-holdout-2"];
const T=144,G=6,H=22,S=T+G;
for (const s of sheets) {
  const img = sharp(dir+s+".png");
  const meta = await img.metadata();
  console.log(s, meta.width, meta.height);
  const groups = [[1,5],[6,10],[11,15]];
  for (const [gi,[a,b]] of groups.entries()) {
    for (const half of [0,1]) {
      const top = half===0?0:H+3*S;
      const hgt = half===0?H+3*S:Math.min(3*S, meta.height-top);
      const src = await sharp(dir+s+".png").extract({left:0,top,width:T+G,height:hgt}).toBuffer();
      const w = (b-a+1)*S;
      const part = await sharp(dir+s+".png").extract({left:a*S,top,width:Math.min(w,meta.width-a*S),height:hgt}).toBuffer();
      const pm = await sharp(part).metadata();
      await sharp({create:{width:S+pm.width,height:hgt,channels:3,background:"#fff"}})
        .composite([{input:src,left:0,top:0},{input:part,left:S,top:0}]).png().toBuffer()
        .then(b=>sharp(b).resize({width:(S+pm.width)*2,kernel:"cubic"}).png().toFile(`${out}${s}-g${gi}-h${half}.png`));
    }
  }
}
