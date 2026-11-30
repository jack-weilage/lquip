import sharp from "/home/user/lquip/node_modules/sharp/dist/index.mjs";
const dir = "/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/";
const out = "/home/user/lquip/bench/lab/verify/judge-high-2/";
const sheets = ["high-corpus-1","high-corpus-2","high-holdout-1","high-holdout-2"];
const groups = [[1,5],[6,10],[11,15]];
for (const s of sheets) {
  const img = sharp(dir + s + ".png");
  const meta = await img.metadata();
  console.log(s, meta.width, meta.height);
  for (let g = 0; g < 3; g++) {
    const [a,b] = groups[g];
    const src = await sharp(dir + s + ".png").extract({left:0, top:0, width:150, height:meta.height}).toBuffer();
    const part = await sharp(dir + s + ".png").extract({left:a*150, top:0, width:(b-a+1)*150, height:meta.height}).toBuffer();
    const w = 150 + (b-a+1)*150;
    const joined = await sharp({create:{width:w, height:meta.height, channels:3, background:"#fff"}})
      .composite([{input:src,left:0,top:0},{input:part,left:150,top:0}]).png().toBuffer();
    await sharp(joined).resize(w*2, meta.height*2, {kernel:"cubic"}).png().toFile(out + s + "-g" + g + ".png");
  }
}
