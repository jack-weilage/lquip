import { writeFileSync } from "node:fs";
const m = await import("/home/user/lquip/bench/methods/lab-tclow-dct-d10.mjs");
writeFileSync(new URL("./d10-orig.css", import.meta.url), m.css);
console.log(m.css.replaceAll("}", "}\n").replaceAll("{result:", "{\n  result:").replaceAll(",--", ",\n  --"));
