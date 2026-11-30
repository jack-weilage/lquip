import sharp from "/home/user/lquip/node_modules/sharp/dist/index.cjs";
const dir = "/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/";
const out = "/home/user/lquip/bench/lab/verify/judge-low-2/";
const sheets = ["low-corpus-1","low-corpus-2","low-holdout-1","low-holdout-2"];
for (const s of sheets) {
  const img = sharp(dir + s + ".png");
  const { data, info } = await img.clone().removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  // detect row bands: any non-white pixel in columns 150..W for y > 22
  const rows = [];
  let start = -1;
  for (let y = 22; y < H; y++) {
    let non = false;
    for (let x = 150; x < W; x += 3) {
      const i = (y * W + x) * 3;
      if (data[i] < 250 || data[i+1] < 250 || data[i+2] < 250) { non = true; break; }
    }
    if (non && start < 0) start = y;
    if (!non && start >= 0) { rows.push([start, y]); start = -1; }
  }
  if (start >= 0) rows.push([start, H]);
  console.log(s, W, H, JSON.stringify(rows));
  for (let r = 0; r < rows.length; r++) {
    const [y0, y1] = rows[r]; const h = y1 - y0;
    const groups = [[1,2,3,4],[5,6,7,8],[9,10,11,12]];
    const strips = [];
    for (const g of groups) {
      const cols = [0, ...g];
      const parts = [];
      for (let k = 0; k < cols.length; k++) {
        const c = cols[k];
        const left = c * 150; const w = Math.min(150, W - left);
        parts.push({ input: await sharp(dir + s + ".png").extract({ left, top: y0, width: w, height: h }).png().toBuffer(), left: k * 150, top: 0 });
      }
      const strip = await sharp({ create: { width: 750, height: h, channels: 3, background: "#fff" } }).composite(parts).png().toBuffer();
      strips.push(strip);
    }
    const comp = await sharp({ create: { width: 750, height: h * 3 + 20, channels: 3, background: "#fff" } })
      .composite(strips.map((b, i) => ({ input: b, left: 0, top: i * (h + 10) }))).png().toBuffer();
    await sharp(comp).resize({ width: 1500, kernel: "cubic" }).png().toFile(`${out}${s}-r${r+1}.png`);
  }
}
