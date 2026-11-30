import sharp from 'sharp';
const dir='/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind3/';
const out='/home/user/lquip/bench/lab/verify/judge-opus-blind3-2/';
for (const s of ['all-corpus-1','all-corpus-2','all-holdout-1','all-holdout-2']) {
  const img=sharp(dir+s+'.png'); const {data,info}=await img.raw().toBuffer({resolveWithObject:true});
  const W=info.width,H=info.height,C=info.channels;
  // detect rows via column B tile region (x 160..300) non-white
  const nonwhite=(y:number)=>{let n=0;for(let x=160;x<300;x+=4){const i=(y*W+x)*C;if(data[i]+data[i+1]+data[i+2]<740)n++;}return n>5;};
  const rows:[number,number][]=[];let st=-1;
  for(let y=24;y<H;y++){const nw=nonwhite(y);if(nw&&st<0)st=y;if(!nw&&st>=0){if(y-st>20)rows.push([st,y]);st=-1;}}
  if(st>=0)rows.push([st,H]);
  console.log(s,rows);
  for(let r=0;r<rows.length;r++){const [a,b]=rows[r];
    for(const [half,x0,x1] of [['a',0,156*7-6],['b',0,W]] as const){
      if(half==='b'){ // source + G..L
        const src=await sharp(dir+s+'.png').extract({left:0,top:a,width:150,height:b-a}).toBuffer();
        const rest=await sharp(dir+s+'.png').extract({left:156*7,top:a,width:W-156*7,height:b-a}).toBuffer();
        const comp=await sharp({create:{width:150+6+W-156*7,height:b-a,channels:3,background:'#fff'}}).composite([{input:src,left:0,top:0},{input:rest,left:156,top:0}]).png().toBuffer();
        await sharp(comp).resize({width:(150+6+W-156*7)*2,kernel:'lanczos3'}).jpeg({quality:92}).toFile(`${out}${s}-r${r+1}-GL.jpg`);
      } else {
        await sharp(dir+s+'.png').extract({left:x0,top:a,width:x1-x0,height:b-a}).resize({width:(x1-x0)*2,kernel:'lanczos3'}).jpeg({quality:92}).toFile(`${out}${s}-r${r+1}-AF.jpg`);
      }
    }
  }
}
