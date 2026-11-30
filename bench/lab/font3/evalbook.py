# Model-side evaluation of a codebook on an image set: encodes every image and reports
#   dE      mean Oklab distance x100 at 32 px (the harness headline)
#   chroma  mean Oklab (a,b) distance x100 at 16 px      } as bench/lab/critic/metrics.mjs defines them,
#   sat     chroma of placeholders / chroma of sources   } but taken on the model render
#   spur    spurious luma gradient at 96 px              }
#   python3 evalbook.py <set> <N,N,..> <book-name> ['<json overrides: {lay, loss, P}>'] ...
import json, sys, os
import numpy as np
from core import *

def luma(x): return x @ np.array([0.299, 0.587, 0.114]) * 255
def gradmag(y):
    g = np.zeros_like(y)
    gx = (y[:-2, 2:] + y[1:-1, 2:] + y[2:, 2:] - y[:-2, :-2] - y[1:-1, :-2] - y[2:, :-2]) / 3
    gy = (y[2:, :-2] + y[2:, 1:-1] + y[2:, 2:] - y[:-2, :-2] - y[:-2, 1:-1] - y[:-2, 2:]) / 3
    g[1:-1, 1:-1] = np.hypot(gx, gy)
    return g
def spur(src96, r96):
    g1, g2 = gradmag(luma(src96)), gradmag(luma(r96))
    h, w = g1.shape
    mx = np.max([g1[1 + dy:h - 1 + dy, 1 + dx:w - 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1)], 0)
    return float(np.maximum(0, g2[1:-1, 1:-1] - mx)[1:-1, 1:-1].mean() / 255 * 100 * 10)
def down(x):
    h, w = x.shape[0] // 2 * 2, x.shape[1] // 2 * 2
    return x[:h, :w].reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3))

_cache = {}
def targets(name):
    if name not in _cache:
        ts = load_targets(name)
        t96 = {r["name"]: r for r in json.load(open(os.path.join(CACHE, f"targets96-{name}.json")))}
        for t in ts:
            r = t96[t["name"]]
            t["rgb96"] = np.frombuffer(base64.b64decode(r["rgb"]), dtype=np.uint8).reshape(r["h"], r["w"], 3) / 255
        _cache[name] = ts
    return _cache[name]

def load_book(name, P=None):
    book = np.load(os.path.join(CACHE, "books", name + ".npy"))
    spec = json.load(open(os.path.join(CACHE, "books", name + ".json")))
    if P:
        pal, ib = palette_book(book, P)
        book = pal[ib] / 255
    else:
        book = np.round(book * 255) / 255
    return book, spec

def evaluate(setname, N, book, spec, lay=None, loss=None, names=None, refine=None):
    lay = {**spec["lay"], **(lay or {})}
    loss = {**spec.get("loss", {}), **(loss or {})}
    rows = []
    for t in targets(setname):
        if names and t["name"] not in names: continue
        g = layout_cached(t, N, spec["bw"], spec["bh"], **lay)
        A, Y, T = system(g, t, **loss)
        idx, _ = encode(g, A, Y, T, book)
        if refine:
            idx = refine_oklab(g, t, book, idx, **refine)
        r = np.clip(render(g, book, idx, t), 0, 1)
        t9 = {**t, "w": t["rgb96"].shape[1], "h": t["rgb96"].shape[0]}
        g9 = layout(t9, N, spec["bw"], spec["bh"], **lay, ws=g.Ws)
        r96 = np.clip(render(g9, book, idx, t9), 0, 1)
        la, lb = srgb_to_oklab(down(t["rgb"])), srgb_to_oklab(down(r))
        rows.append(dict(name=t["name"], chars=g.Ws * g.Hs, dE=delta_e(r, t["rgb"]), chroma=float(np.hypot(la[..., 1] - lb[..., 1], la[..., 2] - lb[..., 2]).mean() * 100),
                         satS=float(np.hypot(la[..., 1], la[..., 2]).mean()), satO=float(np.hypot(lb[..., 1], lb[..., 2]).mean()), spur=spur(t["rgb96"], r96), idx=idx, g=g))
    m = lambda k: float(np.mean([r[k] for r in rows]))
    return dict(chars=m("chars"), dE=m("dE"), chroma=m("chroma"), sat=m("satO") / m("satS"), spur=m("spur")), rows

if __name__ == "__main__":
    setname, Ns = sys.argv[1], [int(x) for x in sys.argv[2].split(",")]
    args = sys.argv[3:]
    i = 0
    while i < len(args):
        name = args[i]; over = {}
        if i + 1 < len(args) and args[i + 1].startswith("{"):
            over = json.loads(args[i + 1]); i += 1
        i += 1
        book, spec = load_book(name, over.get("P"))
        line = f"{name:34s} {json.dumps(over) if over else '':28s}"
        for N in Ns:
            a, _ = evaluate(setname, N, book, spec, over.get("lay"), over.get("loss"), refine=over.get("refine"))
            line += f" | N{N} {a['chars']:5.1f}ch dE {a['dE']:5.2f} chr {a['chroma']:4.2f} sat {a['sat']:.2f} spur {a['spur']:4.2f}"
        print(line, flush=True)
