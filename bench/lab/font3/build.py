# Freezes a trained codebook into a decoder (palette + font) and encodes both evaluation sets with it.
#   python3 build.py <method-suffix> '<json {book, N, P?, lay?, loss?, terms?}>' ...
# Writes bench/lab/font3/methods/<suffix>.json (everything bench/lab/font3/method.mjs needs) and a model-side
# summary line. `lay`/`loss` override what the book was trained with (render sigma, encoder weights).
import json, os, sys, tempfile, base64 as b64
import numpy as np
from core import *
from evalbook import evaluate, targets
import mkfont

OUT = os.path.join(HERE, "methods")
os.makedirs(OUT, exist_ok=True)

def freeze(name, P):
    """Palette-quantised, brightness-sorted codebook: (palette (P,3) int, index book (K,q))."""
    book = np.load(os.path.join(CACHE, "books", name + ".npy"))
    spec = json.load(open(os.path.join(CACHE, "books", name + ".json")))
    pal, ib = palette_book(book, P)
    return pal, sort_book(pal, ib), spec

def build(suffix, o):
    pal, ib, spec = freeze(o["book"], o.get("P", 64))
    book = pal[ib] / 255
    lay = {**spec["lay"], **o.get("lay", {})}
    loss = {**spec.get("loss", {}), **o.get("loss", {})}
    out = dict(id=suffix, kind=lay["kind"], bw=spec["bw"], bh=spec["bh"], N=o["N"], K=len(ib), palette=pal.tolist(), book=ib.tolist(), lay=lay, loss=loss, refine=o.get("refine"), payloads={})
    if lay["kind"] == "nodes":
        with tempfile.TemporaryDirectory() as d:
            mkfont.build(dict(bw=spec["bw"], bh=spec["bh"], palette=pal.tolist(), book=ib.tolist(), chars=ALPHABET, ramp=lay.get("rampk", "smooth"), terms=o.get("terms", 4)), os.path.join(d, "f.ttf"))
            out["woff2"] = b64.b64encode(open(os.path.join(d, "f.woff2"), "rb").read()).decode()
    line = f"{suffix:26s}"
    for setname in ("corpus", "holdout"):
        agg, rows = evaluate(setname, o["N"], book, dict(bw=spec["bw"], bh=spec["bh"], lay=lay, loss=loss), refine=o.get("refine"))
        for r in rows:
            attr, text = payload(r["g"], r["idx"])
            out["payloads"][r["name"]] = [attr, text]
        line += f" | {setname} {agg['chars']:5.1f}ch dE {agg['dE']:5.2f} chr {agg['chroma']:4.2f} sat {agg['sat']:.2f} spur {agg['spur']:4.2f}"
    json.dump(out, open(os.path.join(OUT, suffix + ".json"), "w"))
    print(line, flush=True)

if __name__ == "__main__":
    a = sys.argv[1:]
    for i in range(0, len(a), 2):
        build(a[i], json.loads(a[i + 1]))
