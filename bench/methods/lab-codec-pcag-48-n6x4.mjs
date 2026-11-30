// Codec oracle (not CSS): "pcag-48" from bench/lab/codec/layouts.json, rendered the way a CSS decoder could:
// one fixed coefficient->node matrix (bench/lab/codec/decoder-pcag-48-n6x4-c2x2.json), bilinear between nodes.
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("pcag-48", { nodes: { L: [6, 4], C: [2, 2] }, nodeOpts: { transpose: false, fixed: true } });
