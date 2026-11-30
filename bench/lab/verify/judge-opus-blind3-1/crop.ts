import sharp from 'sharp';
const base='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind3/';
const out='/home/user/lquip/bench/lab/verify/judge-opus-blind3-1/';
const jobs:[string,number][]= [['all-corpus-1',0],['all-corpus-1',4],['all-corpus-2',1],['all-corpus-2',4],['all-holdout-1',0],['all-holdout-1',5],['all-holdout-2',1],['all-holdout-2',4]];
for (const [s,r] of jobs){
  const img=sharp(base+s+'.png');
  const y=22+r*156;
  for (const [name,cols] of [['a',[0,1,2,3,4,5,6]],['b',[0,7,8,9,10,11,12]]] as const){
    const tiles=await Promise.all(cols.map(c=>sharp(base+s+'.png').extract({left:c*156,top:y,width:150,height:150}).resize(300,300,{kernel:'lanczos3'}).toBuffer()));
    await sharp({create:{width:7*306,height:300,channels:3,background:'#fff'}}).composite(tiles.map((t,i)=>({input:t,left:i*306,top:0}))).jpeg({quality:92}).toFile(`${out}${s}-r${r}-${name}.jpg`);
  }
}
