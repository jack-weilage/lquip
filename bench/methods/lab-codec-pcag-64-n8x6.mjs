// Codec oracle (not CSS): "pcag-64" from bench/lab/codec/layouts.json, rendered the way a CSS decoder could:
// one fixed coefficient->node matrix (bench/lab/codec/decoder-pcag-64-n8x6-c2x2.json), bilinear between nodes.
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("pcag-64", { nodes: { L: [8, 6], C: [2, 2] }, nodeOpts: { transpose: false, fixed: true } });
