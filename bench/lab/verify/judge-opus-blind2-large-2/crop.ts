import sharp from 'sharp';
const dir='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind2/';
const out='/home/user/lquip/bench/lab/verify/judge-opus-blind2-large-2/';
const jobs:[string,number][]=[['large-corpus-1',1],['large-corpus-1',4],['large-corpus-2',1],['large-corpus-2',3],['large-holdout-1',2],['large-holdout-1',5],['large-holdout-2',1],['large-holdout-2',3]];
for(const [s,r] of jobs){
  const y=22+r*156;
  for(const [name,cols] of [['a',[0,1,2,3,4,5,6,7]],['b',[0,8,9,10,11,12,13]]] as [string,number[]][]){
    const parts=await Promise.all(cols.map(c=>sharp(dir+s+'.png').extract({left:c*156,top:y,width:150,height:150}).resize(300,300,{kernel:'lanczos3'}).png().toBuffer()));
    await sharp({create:{width:cols.length*306,height:300,channels:3,background:'#fff'}}).composite(parts.map((p,i)=>({input:p,left:i*306,top:0}))).jpeg({quality:92}).toFile(`${out}${s}-r${r}-${name}.jpg`);
  }
}
