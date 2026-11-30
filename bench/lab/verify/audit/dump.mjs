// Dump decoder css + payloads for the audited methods.
import { loadMethod, loadCorpus, serializePayload, cssSizes } from "../../../lib/harness.mjs";
import sharp from "sharp";
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
export const HERE = dirname(fileURLToPath(import.meta.url));
export const METHODS = ["baseline","lab-enc20-cast","lab-enc20-fn","lab-enc20-attr","lab-tclow-sep-d6","lab-tclow-dct-d8","lab-tclow-dct-d10","lab-tclow-dct-d16","lab-critic-prog-p16-l15-f19","lab-critic-prog-p16-l15-f19-cover","lab-tchigh-s103-n10x7","lab-tchigh-s149-n12x8-blobs","lab-tchigh-f265-n12x8","lab-tchigh-pcm170-n10x7-q4","lab-priorart-lumagrid-4x3-attr","lab-priorart-lumagrid-8x6-180b"];
export const IMAGES = ["kodim23","kodim19","p-wide-1","p-square-1","kodim03","p-portrait-1"];
if (import.meta.main) {
  mkdirSync(join(HERE,"css"),{recursive:true});
  const images = await loadCorpus(IMAGES);
  const out = {};
  for (const id of METHODS) {
    const m = await loadMethod(id);
    writeFileSync(join(HERE,"css",id+".css"), m.css);
    const pay = [];
    for (const im of images) {
      const enc = await m.encode(im.path,{sharp,name:im.name});
      const s = serializePayload(enc);
      pay.push({name:im.name,w:im.width,h:im.height,attrText:s.attrText,inner:s.inner,bytes:s.bytes,attrs:s.attrs});
    }
    out[id] = {element:m.element,bits:m.bits,description:m.description,cssSizes:cssSizes(m.css),payloads:pay,keys:Object.keys(m)};
    console.log("==",id,m.element,"bits",m.bits,JSON.stringify(cssSizes(m.css)));
    console.log("   ",m.description);
    for (const p of pay.slice(0,3)) console.log("   ",p.name,p.bytes+"B",p.attrText.slice(0,300), p.inner?("INNER:"+p.inner.slice(0,100)):"");
  }
  writeFileSync(join(HERE,"payloads.json"), JSON.stringify(out,null,1));
}
