// Codec oracle (not CSS): RECOMMENDED layout "pcas-48" rendered the way a CSS decoder could: one fixed
// coefficient->node matrix (bench/lab/codec/decoder-pcas-48-n8x6-c2x2.json), bilinear between nodes.
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("pcas-48", { nodes: { L: [8, 6], C: [2, 2] }, nodeOpts: { transpose: false, fixed: true } });
