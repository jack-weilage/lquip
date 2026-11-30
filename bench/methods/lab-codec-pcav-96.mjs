// Codec oracle (not CSS): "pcav-96" = chroma-safe PCA layout with chroma weight 6 in the bit allocation (more a/b AC components).
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("pcav-96");
