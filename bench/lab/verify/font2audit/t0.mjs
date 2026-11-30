import { items } from "./lib.mjs";
const { css, items: it } = await items("lab-font2-n24", "corpus", 6);
console.log(css.replace(/base64,[A-Za-z0-9+/=]+/, "base64,…"));
console.log(it.map((i) => `${i.name} ${i.attr}="${i.text}" ${i.w}x${i.h}`).join("\n"));
