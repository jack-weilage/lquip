---

lquip: patch

---

Stop bundling sharp into the published build. The bundled copy of sharp's JavaScript could not load the native binary of any other installed sharp version, which caused errors such as `A boolean was expected` with sharp 0.34.5 and 0.35. sharp is now a regular external dependency, and both 0.34 and 0.35 are supported.

Also fixes the `exports` map so the `types` condition resolves first, and stops stray declaration files from being published.
