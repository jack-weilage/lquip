import sharp from "/home/user/lquip/node_modules/sharp/dist/index.mjs";
const dir = "/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/";
const out = "/home/user/lquip/bench/lab/verify/judge-high-1/";
const T=144,G=6,H=22,S=T+G;
const L="ABCDEFGHIJKLMNO";
async function mont(name, cols, rows, scale=3){
  const comps=[];
  for (const [ri,[s,r]] of rows.entries()){
    for (const [ci,c] of ["src",...cols].entries()){
      const col = c==="src"?0:L.indexOf(c)+1;
      const buf = await sharp(dir+s+".png").extract({left:col*S,top:H+r*S,width:T,height:T}).resize({width:T*scale,kernel:"cubic"}).png().toBuffer();
      comps.push({input:buf,left:ci*(T*scale+8),top:ri*(T*scale+8)});
    }
  }
  await sharp({create:{width:(cols.length+1)*(T*scale+8),height:rows.length*(T*scale+8),channels:3,background:"#fff"}}).composite(comps).png().toFile(out+name+".png");
}
await mont("fam-luma-1", ["D","F","M","N","O"], [["high-corpus-2",0],["high-holdout-2",1],["high-corpus-2",2]], 2.5);
await mont("fam-luma-2", ["D","F","M","N","O"], [["high-holdout-1",3],["high-holdout-2",3],["high-corpus-1",2]], 2.5);
await mont("fam-det", ["E","G","L","M"], [["high-corpus-2",0],["high-holdout-2",1],["high-holdout-1",1]], 3);
await mont("fam-col-1", ["A","C","I","J","K"], [["high-holdout-2",1],["high-corpus-2",4],["high-holdout-1",3]], 2.5);
await mont("fam-col-2", ["A","C","I","J","K"], [["high-corpus-1",4],["high-holdout-2",5],["high-corpus-1",1]], 2.5);
await mont("fam-low", ["B","H","N","K"], [["high-corpus-1",0],["high-holdout-1",4],["high-corpus-2",2]], 3);
