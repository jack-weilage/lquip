// Reference numbers on the held-out set for methods of other labs, WITHOUT writing into bench/out (save: false).
//   bun bench/lab/tclow/ref-holdout.mjs lab-priorart-lumagrid-4x3-attr ...
import { runMethod } from "../../lib/harness.mjs";
for (const id of process.argv.slice(2)) await runMethod(id, { corpus: "holdout", save: false });
