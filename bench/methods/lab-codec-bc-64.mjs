// Codec oracle (not CSS): see bench/lab/codec/oracle.mjs and layouts.json ("bc-64").
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("bc-64");
