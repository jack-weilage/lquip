import sharp from 'sharp';
const dir='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/';
const out='/home/user/lquip/bench/lab/verify/judge-opus-blind-low-1/';
for (const s of ['low-corpus-1','low-corpus-2','low-holdout-1','low-holdout-2']) {
  const img=sharp(dir+s+'.png'); const m=await img.metadata();
  const {data,info}=await sharp(dir+s+'.png').removeAlpha().raw().toBuffer({resolveWithObject:true});
  // find row bands: rows where any pixel across x in [0,1944] is non-white (skip header 22)
  const W=info.width,H=info.height; const nonwhite:boolean[]=[];
  for(let y=0;y<H;y++){let nw=false;for(let x=150;x<W;x+=3){const i=(y*W+x)*3;if(data[i]<245||data[i+1]<245||data[i+2]<245){nw=true;break;}}nonwhite.push(nw);}
  const bands:[number,number][]=[];let st=-1;
  for(let y=24;y<H;y++){if(nonwhite[y]&&st<0)st=y;if(!nonwhite[y]&&st>=0){bands.push([st,y]);st=-1;}}
  if(st>=0)bands.push([st,H]);
  console.log(s,W,H,JSON.stringify(bands));
  let r=0;
  for(const [a,b] of bands){ if(b-a<20)continue; r++;
    for(const [half,x0,x1] of [[1,0,150*7],[2,150*6,W]] as const){
      const left = half===1?0:x0; const w=(half===1?150*7:W-x0);
      // for half 2, include source too by compositing
      const strip=await sharp(dir+s+'.png').extract({left,top:a,width:Math.min(w,W-left),height:b-a}).toBuffer();
      let final=strip;
      if(half===2){const src=await sharp(dir+s+'.png').extract({left:0,top:a,width:150,height:b-a}).toBuffer();
        final=await sharp({create:{width:150+Math.min(w,W-left),height:b-a,channels:3,background:'#fff'}}).composite([{input:src,left:0,top:0},{input:strip,left:150,top:0}]).png().toBuffer();}
      const meta=await sharp(final).metadata();
      await sharp(final).resize(meta.width!*2,meta.height!*2,{kernel:'lanczos3'}).jpeg({quality:92}).toFile(`${out}${s}-r${r}-h${half}.jpg`);
    }
  }
}
