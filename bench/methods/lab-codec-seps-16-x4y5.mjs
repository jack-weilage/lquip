// Codec oracle (not CSS): separable luma layout "seps-16" (bench/lab/codec/layouts-safe.json): L = f(x) + g(y), flat chroma.
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("seps-16", { cross: { x: 4, y: 5 } });
