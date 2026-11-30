// Writes one thin harness method per config: bench/methods/lab-tchigh-<name>.mjs
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { configs } from "./configs.mjs";
import { LAB } from "./lib.mjs";
const only = process.argv.slice(2);
let n = 0;
for (const name of Object.keys(configs)) {
	if (name === "t2" || name === "s3") continue;
	if (only.length && !only.includes(name)) continue;
	writeFileSync(join(LAB, "..", "..", "methods", `lab-tchigh-${name}.mjs`), `// tchigh: transform codec on a bare <img>, several decimal numbers per image (see bench/lab/tchigh/README.md).\nimport { method } from "../lab/tchigh/method.mjs";\nexport const { id, description, bits, element, css, encode } = await method(${JSON.stringify(name)});\n`);
	n++;
}
console.log(n, "methods written");
