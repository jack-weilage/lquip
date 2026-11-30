// usage: bun bench/lab/font3/sheet.mjs <out.png> <corpus> <tile> <ids,comma> <images,comma>
import { contactSheet } from "../../lib/harness.mjs";
const [output, corpus, tile, ids, images] = process.argv.slice(2);
console.log(await contactSheet(ids.split(","), { filter: images?.split(","), tile: +tile, output, corpus }));
