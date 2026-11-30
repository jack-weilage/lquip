# Builds a nodes font from a random codebook, renders random payloads in Chromium and compares with the model.
import json, os, subprocess, sys
import numpy as np
from PIL import Image
from core import *
from mkfont import build
S = sys.argv[1]
rng = np.random.default_rng(5)
for bw, bh in ((1, 1), (2, 1), (3, 2), (2, 2), (1, 2)):
    for kind in ("smooth", "linear"):
        P, K, e = 64, 90, 0.35
        pal = rng.integers(0, 256, (P, 3))
        ib = rng.integers(0, P, (K, bw * bh))
        spec = dict(bw=bw, bh=bh, palette=pal.tolist(), book=ib.tolist(), chars=ALPHABET, ramp=kind, terms=int(os.environ.get("TERMS", 4)))
        ttf = f"{S}/v01-{bw}x{bh}-{kind}.ttf"
        build(spec, ttf)
        cases, meta = [], []
        for (w, h, Ws) in ((384, 256, 4), (384, 256, 2), (300, 400, 3), (384, 215, 5)):
            t = dict(w=w, h=h, renderW=w, renderH=h)
            g = layout(t, 0, bw, bh, kind="nodes", e=e, rampk=kind, ws=Ws)
            idx = rng.integers(0, K, g.Ws * g.Hs)
            name, text = payload(g, idx)
            out = f"{S}/v01-{bw}x{bh}-{kind}-{w}x{h}-{Ws}.png"
            cases.append([name, text, w, h, out]); meta.append((t, g, idx, out))
        subprocess.run(["bun", "v01-nodes.mjs", ttf, json.dumps(dict(bw=bw, bh=bh, e=e)), json.dumps(cases)], check=True)
        errs = []
        for t, g, idx, out in meta:
            model = render(g, pal[ib] / 255, idx, t) * 255
            shot = np.asarray(Image.open(out).convert("RGB")).astype(float)
            d = np.abs(model - shot)
            errs.append((d.mean(), d.max(), np.percentile(d, 99.9)))
        print(f"{bw}x{bh} {kind:7s} woff2 {os.path.getsize(ttf.replace('.ttf', '.woff2'))} B | mean/max/p99.9 abs diff per case:", " ".join(f"{a:.2f}/{b:.0f}/{c:.0f}" for a, b, c in errs), flush=True)
