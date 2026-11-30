// show.mjs: print the landscape decoder of a primitive. usage: bun show.mjs svgkey 4 3 '{"sigma":0.5}'
import { make } from "./prims.mjs";
import { makeDct } from "./dct.mjs";
const [prim, W, H, o] = process.argv.slice(2);
const m = prim === "dct" ? makeDct(+W, +H, o ?? "rect") : make(prim, +W, +H, o ? JSON.parse(o) : {});
console.log(m.landscapeCss);
