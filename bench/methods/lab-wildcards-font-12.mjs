// Font-as-decoder: 1 printable ASCII char = 1 blurred cell from a 90-colour palette baked into a constant COLRv0 font.
import { make } from "../lab/wildcards/fontcell.mjs";
const m = make({ N: 12, sigma: 0.5 });
export const id = "lab-wildcards-font-12";
export const description = "wrapper div + ::before text in a constant COLRv0 font (data: URL, 90-colour palette): ~12 chars = ~12 blurred cells, ICM encoder on dE; zero CSS arithmetic";
export const element = m.element;
export const bits = m.bits;
export const css = m.css;
export const encode = m.encode;
