// dump css + field layout for the methods under test
import { writeFileSync, mkdirSync } from "node:fs";
const ids = ["lab-tclow-sep-d6","lab-tclow-dct-d8","lab-tclow-dct-d10","lab-tclow-dct-d16","lab-critic-prog-p16-l15-f19","lab-enc20-cast","lab-enc20-fn","lab-enc20-attr"];
mkdirSync(new URL("./css/", import.meta.url), { recursive: true });
for (const id of ids) {
  const m = await import(`../../../methods/${id}.mjs`);
  writeFileSync(new URL(`./css/${id}.css`, import.meta.url), m.css);
  console.log(id, m.css.length, m.element, m.description);
}
