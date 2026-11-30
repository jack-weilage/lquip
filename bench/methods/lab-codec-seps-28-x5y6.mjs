// Codec oracle (not CSS): separable luma layout "seps-28" (bench/lab/codec/layouts-safe.json): L = f(x) + g(y), flat chroma.
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("seps-28", { cross: { x: 5, y: 6 } });
