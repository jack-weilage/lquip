// Debug helper: computed background of one element for a config and payload.
import { createRequire } from "node:module";
import { configs } from "../configs.mjs";
import { build } from "../gen.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const codec = await build({ ...configs[process.argv[2]] });
const payload = process.argv[3] ?? String(codec.total - 1);
const browser = await chromium.launch();
const page = await browser.newPage();
page.on("console", (m) => console.log("console:", m.text()));
await page.setContent(`<style>${codec.css}</style><img id=a l="${payload}" width=30 height=20>`);
const bg = await page.evaluate(() => getComputedStyle(document.getElementById("a")).background);
console.log(bg.slice(0, 600));
console.log(codec.css.slice(0, 1500));
await browser.close();
