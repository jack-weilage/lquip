# e01: renderer capability with unquantised least-squares cell colours (no codebook), corpus, model dE at 32 px.
import numpy as np
from core import *
ts = load_targets("corpus")
def run(label, N, bw, bh, lay, loss=dict()):
    de, ch, sp = [], [], []
    for t in ts:
        g = layout(t, N, bw, bh, **lay)
        A, Y, T = system(g, t, **loss)
        X = solve_cells(A, Y, T)
        r = (g.B @ X).reshape(t["h"], t["w"], 3)
        de.append(delta_e(r, t["rgb"])); ch.append(g.Ws * g.Hs)
    print(f"{label:44s} N{N:<3d} chars {np.mean(ch):5.1f} cells {np.mean(ch)*bw*bh:6.1f}  dE {np.mean(de):.3f}")
for N in (6, 24):
    for s in (0.5, 0.85, 1.2, 1.6):
        run(f"blur 3x2 s{s}", N, 3, 2, dict(kind="blur", sigma=s))
    for k in ("linear", "mix", "smooth"):
        for e in (0.0, 0.35, 1.0):
            run(f"nodes 3x2 {k} e{e}", N, 3, 2, dict(kind="nodes", rampk=k, e=e))
    run("blur 2x2 s0.85", N, 2, 2, dict(kind="blur", sigma=0.85))
    run("nodes 2x2 smooth e.35", N, 2, 2, dict(kind="nodes"))
    run("blur 1x1 s0.85", N, 1, 1, dict(kind="blur", sigma=0.85))
    run("nodes 1x1 smooth e.35", N, 1, 1, dict(kind="nodes"))
