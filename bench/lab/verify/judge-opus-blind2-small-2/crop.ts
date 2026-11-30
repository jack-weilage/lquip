import sharp from 'sharp';
const dir='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind2/';
const out='/home/user/lquip/bench/lab/verify/judge-opus-blind2-small-2/';
const jobs:[string,number,number,string][]= [
 ['small-corpus-1',40,315,'c1a'],['small-corpus-1',350,620,'c1b'],['small-corpus-1',660,955,'c1c'],
 ['small-corpus-2',40,310,'c2a'],['small-corpus-2',350,620,'c2b'],['small-corpus-2',640,910,'c2c'],
 ['small-holdout-1',20,330,'h1a'],['small-holdout-1',330,625,'h1b'],['small-holdout-1',640,930,'h1c'],
 ['small-holdout-2',45,315,'h2a'],['small-holdout-2',330,615,'h2b'],['small-holdout-2',640,940,'h2c'],
];
for (const [f,y0,y1,n] of jobs){
  const img=sharp(dir+f+'.png'); const m=await img.metadata();
  const h=Math.min(y1,m.height!)-y0;
  for (const [half,x0,x1] of [['L',0,936],['R',936,m.width!]] as const){
    const parts=[];
    // include source column on right half
    const left=await sharp(dir+f+'.png').extract({left:x0,top:y0,width:x1-x0,height:h}).toBuffer();
    let buf=left;
    if(half==='R'){
      const src=await sharp(dir+f+'.png').extract({left:0,top:y0,width:156,height:h}).toBuffer();
      buf=await sharp({create:{width:156+x1-x0,height:h,channels:3,background:'#fff'}}).composite([{input:src,left:0,top:0},{input:left,left:156,top:0}]).png().toBuffer();
    }
    await sharp(buf).resize({width:Math.round((half==='R'?156+x1-x0:x1-x0)*1.8)}).jpeg({quality:92}).toFile(`${out}${n}${half}.jpg`);
  }
}
