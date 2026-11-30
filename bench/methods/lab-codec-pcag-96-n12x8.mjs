// Codec oracle (not CSS): "pcag-96" from bench/lab/codec/layouts.json, rendered the way a CSS decoder could:
// one fixed coefficient->node matrix (bench/lab/codec/decoder-pcag-96-n12x8-c2x2.json), bilinear between nodes.
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("pcag-96", { nodes: { L: [12, 8], C: [2, 2] }, nodeOpts: { transpose: false, fixed: true } });
