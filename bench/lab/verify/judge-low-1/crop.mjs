import sharp from "/home/user/lquip/node_modules/sharp/dist/index.cjs";
const dir = "/tmp/claude-0/-home-user-lquip/60f9b0fe-2044-51cf-9148-dae81f15374e/scratchpad/verify/blind/";
const out = "/home/user/lquip/bench/lab/verify/judge-low-1/";
const sheets = ["low-corpus-1","low-corpus-2","low-holdout-1","low-holdout-2"];
for (const s of sheets) {
  const img = sharp(dir + s + ".png");
  const m = await img.metadata();
  console.log(s, m.width, m.height);
  for (let r = 0; r < 6; r++) {
    const top = 22 + r * 150;
    const h = Math.min(144, m.height - top);
    if (h <= 0) continue;
    for (const [name, cols] of [["a", [0,1,2,3,4,5,6]], ["b", [0,7,8,9,10,11,12]]]) {
      const parts = [];
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        const buf = await sharp(dir + s + ".png").extract({ left: c * 150, top, width: Math.min(144, m.width - c*150), height: h }).resize({ width: 288, kernel: "cubic" }).toBuffer();
        parts.push({ input: buf, left: i * 294, top: 0 });
      }
      await sharp({ create: { width: 294 * 7, height: h * 2, channels: 3, background: "#fff" } }).composite(parts).png().toFile(`${out}${s}-r${r}-${name}.png`);
    }
  }
}
