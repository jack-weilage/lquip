// 3x2 full-colour radial blobs + 9-bit base; colours LS-fitted; payload = ascending decimal list l="A,B[,C]" split by min/clamp/max.
import { makeBlobGrid } from "../lab/carriers/blobgrid.mjs";
const m = makeBlobGrid(3, 2);
export const id = "lab-carriers-blob3x2";
export const description = "3x2 colour blobs (12-bit each, LS-fitted) + base in one attr: l=\"A,B,C\" split with min()/clamp()/max()";
export const bits = m.bits;
export const css = m.css;
export const encode = m.encode;
