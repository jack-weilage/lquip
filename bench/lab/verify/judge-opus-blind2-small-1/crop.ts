import sharp from 'sharp';
const dir='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind2/';
const out='/home/user/lquip/bench/lab/verify/judge-opus-blind2-small-1/';
for (const s of ['small-corpus-1','small-corpus-2','small-holdout-1','small-holdout-2']) {
  const img = sharp(dir+s+'.png'); const m = await img.metadata();
  for (let r=0;r<6;r++){
    const y=22+r*156; const h=Math.min(150,m.height!-y);
    for (const [name,cols] of [['a',[0,1,2,3,4,5,6]],['b',[0,7,8,9,10,11]]] as const){
      const parts=[];
      for (let k=0;k<cols.length;k++){
        const buf=await sharp(dir+s+'.png').extract({left:cols[k]*156,top:y,width:150,height:h}).resize(300,h*2,{kernel:'lanczos3'}).toBuffer();
        parts.push({input:buf,left:k*306,top:0});
      }
      await sharp({create:{width:cols.length*306,height:h*2,channels:3,background:'#fff'}}).composite(parts).jpeg({quality:92}).toFile(`${out}${s}-r${r}-${name}.jpg`);
    }
  }
}
