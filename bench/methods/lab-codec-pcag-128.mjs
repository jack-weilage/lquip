// Codec oracle (not CSS): see bench/lab/codec/oracle.mjs and layouts.json ("pcag-128").
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("pcag-128");
