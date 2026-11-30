import sharp from 'sharp';
const dir='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/';
const out='/home/user/lquip/bench/lab/verify/judge-opus-blind-high-1/';
const jobs:[string,number][]=[['high-corpus-1',1],['high-corpus-1',4],['high-corpus-2',1],['high-corpus-2',3],['high-holdout-1',2],['high-holdout-1',4],['high-holdout-2',3],['high-holdout-2',1]];
for (const [s,r] of jobs){
  const y=22+r*150;
  for (const [half,cols] of [['a',[0,1,2,3,4,5,6,7]],['b',[0,8,9,10,11,12,13,14,15]]] as const){
    const parts=await Promise.all(cols.map(c=>sharp(dir+s+'.png').extract({left:c*150,top:y,width:144,height:144}).resize(288,288,{kernel:'nearest'}).toBuffer()));
    const W=cols.length*296;
    await sharp({create:{width:W,height:288,channels:3,background:'#fff'}}).composite(parts.map((p,i)=>({input:p,left:i*296,top:0}))).jpeg({quality:92}).toFile(`${out}${s}-r${r}-${half}.jpg`);
  }
}
