import sharp from 'sharp';
const B='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/';
const O='/home/user/lquip/bench/lab/verify/judge-opus-blind-high-2/';
// source + J,K,L,M,N,O,A for several rows stacked
const cols=[0,1,3,9,10,11,15,7];
const jobs:[string,number][]=[['high-holdout-1',2],['high-corpus-1',2],['high-holdout-2',2],['high-corpus-2',0],['high-holdout-1',3],['high-holdout-2',5]];
for (const [s,r] of jobs){
  const comps=[];
  for (let i=0;i<cols.length;i++){
    comps.push({input:await sharp(B+s+'.png').extract({left:cols[i]*150,top:22+r*150,width:150,height:144}).toBuffer(),left:i*150,top:0});
  }
  const b=await sharp({create:{width:cols.length*150,height:144,channels:3,background:'#fff'}}).composite(comps).png().toBuffer();
  await sharp(b).resize({width:cols.length*300}).jpeg({quality:92}).toFile(O+`x-${s}-r${r}.jpg`);
}
