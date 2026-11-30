// Codec oracle (not CSS): "pcag-128" from bench/lab/codec/layouts.json, rendered the way a CSS decoder could:
// one fixed coefficient->node matrix (bench/lab/codec/decoder-pcag-128-n12x8-c3x2.json), bilinear between nodes.
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("pcag-128", { nodes: { L: [12, 8], C: [3, 2] }, nodeOpts: { transpose: false, fixed: true } });
