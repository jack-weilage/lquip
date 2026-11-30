// chroma lab: tclow dct codec with chroma-from-luma / chroma-weighted allocation (see bench/lab/verify/chroma/README.md).
import { method } from "../lab/verify/chroma/method.mjs";
export const { id, description, bits, element, css, encode } = await method("d12-cfl");
