// Writes one thin harness method per config: bench/methods/lab-tclow-<name>.mjs
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { configs } from "./configs.mjs";
import { LAB } from "./lib.mjs";
for (const name of Object.keys(configs)) {
	writeFileSync(join(LAB, "..", "..", "methods", `lab-tclow-${name}.mjs`), `// tclow: transform codec on a bare <img>, one decimal number per image (see bench/lab/tclow/README.md).\nimport { method } from "../lab/tclow/method.mjs";\nexport const { id, description, bits, element, css, encode } = await method(${JSON.stringify(name)});\n`);
}
console.log(Object.keys(configs).length, "methods written");
