import sharp from 'sharp';
const dir='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind2/';
const out='/home/user/lquip/bench/lab/verify/judge-opus-blind2-large-1/';
const jobs:[string,number][]= [['large-corpus-1',0],['large-corpus-1',1],['large-corpus-2',1],['large-corpus-2',3],['large-holdout-1',2],['large-holdout-1',5],['large-holdout-2',1],['large-holdout-2',4]];
for (const [s,r] of jobs){
  const img=sharp(dir+s+'.png'); const m=await img.metadata();
  const top=22+r*156;
  for (const [h,x0,n] of [[0,0,7],[1,7*156,7]] as const){
    const w=Math.min(n*156, m.width!-x0);
    let buf = await sharp(dir+s+'.png').extract({left:x0,top,width:w,height:150}).resize(w*2,300,{kernel:'lanczos3'}).jpeg({quality:92}).toBuffer();
    if(h===1){ const src=await sharp(dir+s+'.png').extract({left:0,top,width:150,height:150}).resize(300,300).toBuffer();
      buf = await sharp({create:{width:w*2+312,height:300,channels:3,background:'#fff'}}).composite([{input:src,left:0,top:0},{input:buf,left:312,top:0}]).jpeg({quality:92}).toBuffer(); }
    await sharp(buf).toFile(`${out}${s}-r${r}-h${h}.jpg`);
  }
}
