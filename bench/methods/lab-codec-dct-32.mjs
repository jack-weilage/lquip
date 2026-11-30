// Codec oracle (not CSS): see bench/lab/codec/oracle.mjs and layouts.json ("dct-32").
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("dct-32");
