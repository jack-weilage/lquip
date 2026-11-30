import sharp from 'sharp';
const dir='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/';
const out='/home/user/lquip/bench/lab/verify/judge-opus-blind-low-2/';
for (const s of ['low-corpus-1','low-corpus-2','low-holdout-1','low-holdout-2']) {
  const img=sharp(dir+s+'.png');
  const {data,info}=await img.clone().raw().removeAlpha().toBuffer({resolveWithObject:true});
  const W=info.width,H=info.height;
  // find row bands: rows (y>22) where any pixel in columns 0..W is non-white
  const nonwhite:boolean[]=[];
  for(let y=0;y<H;y++){let nw=false;for(let x=150;x<W;x+=3){const i=(y*W+x)*3;if(data[i]<245||data[i+1]<245||data[i+2]<245){nw=true;break;}}nonwhite.push(nw&&y>22);}
  const bands:[number,number][]=[];let st=-1;
  for(let y=0;y<=H;y++){const v=y<H&&nonwhite[y];if(v&&st<0)st=y;if(!v&&st>=0){if(y-st>20)bands.push([st,y]);st=-1;}}
  console.log(s,W,H,bands);
  for(let r=0;r<bands.length;r++){const [a,b]=bands[r];
    for(const [half,x0,cols] of [['a',0,7],['b',0,1]] as const){}
    const left=await sharp(dir+s+'.png').extract({left:0,top:a,width:150*7,height:b-a}).toBuffer();
    const src=await sharp(dir+s+'.png').extract({left:0,top:a,width:150,height:b-a}).toBuffer();
    const right=await sharp(dir+s+'.png').extract({left:150*7,top:a,width:W-150*7,height:b-a}).toBuffer();
    const h=b-a;
    const comb=await sharp({create:{width:150*7,height:h*2+10,channels:3,background:'#fff'}}).composite([{input:left,left:0,top:0},{input:src,left:0,top:h+10},{input:right,left:150,top:h+10}]).png().toBuffer();
    await sharp(comb).resize({width:150*7*2,kernel:'lanczos3'}).jpeg({quality:92}).toFile(`${out}${s}-r${r+1}.jpg`);
  }
}
