import sharp from 'sharp';
const B='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/';
const O='/home/user/lquip/bench/lab/verify/judge-opus-blind-high-2/';
const jobs:[string,number][]=[['high-corpus-1',0],['high-corpus-1',1],['high-corpus-1',4],['high-corpus-2',1],['high-corpus-2',4],['high-holdout-1',0],['high-holdout-1',2],['high-holdout-1',4],['high-holdout-2',3],['high-holdout-2',1]];
for (const [s,r] of jobs){
  const m=await sharp(B+s+'.png').metadata();
  // two halves: cols 0-7 and 0 + 8-15
  const top=22+r*150;
  const a=await sharp(B+s+'.png').extract({left:0,top,width:8*150,height:144}).resize({width:2400}).jpeg({quality:92}).toFile(O+`${s}-r${r}-a.jpg`);
  const src=await sharp(B+s+'.png').extract({left:0,top,width:150,height:144}).toBuffer();
  const rest=await sharp(B+s+'.png').extract({left:8*150,top,width:Math.min(7*150,m.width!-1200),height:144}).toBuffer();
  await sharp({create:{width:1200,height:144,channels:3,background:'#fff'}}).composite([{input:src,left:0,top:0},{input:rest,left:150,top:0}]).png().toBuffer().then(b=>sharp(b).resize({width:2400}).jpeg({quality:92}).toFile(O+`${s}-r${r}-b.jpg`));
}
