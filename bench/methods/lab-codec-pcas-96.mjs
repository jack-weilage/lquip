// Codec oracle (not CSS): RECOMMENDED layout "pcas-96" (PCA basis, 2-bit gain, guaranteed chroma DC bits), ideal continuous render.
import { makeOracle } from "../lab/codec/oracle.mjs";
export const { id, description, bits, renderPixels } = makeOracle("pcas-96");
