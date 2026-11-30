// Codec oracle (not CSS): RECOMMENDED layout "pcas-20" rendered the way a CSS decoder could: one fixed
// coefficient->node matrix (bench/lab/codec/decoder-pcas-20-n4x3-c1x1.json), bilinear between nodes.
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("pcas-20", { nodes: { L: [4, 3], C: [1, 1] }, nodeOpts: { transpose: false, fixed: true } });
