import { all } from "./methods.mjs";
for (const m of await all()) console.log(m.id, m.total, m.fields.map((f) => `${f.name}:${f.m}@${f.S}`).join(" "));
