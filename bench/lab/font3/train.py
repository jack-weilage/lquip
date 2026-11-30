# Trains one codebook and stores it (continuous colours) in cache/books/<name>.npy.
#   python3 train.py <name> '<json spec>'
# spec: { bw, bh, Ns, lay: {kind, sigma|e|rampk}, loss: {cw, grad, tblur, gblur}, K, iters, limit }
import json, sys, time, os
import numpy as np
from core import *
name, spec = sys.argv[1], json.loads(sys.argv[2])
out = os.path.join(CACHE, "books", name + ".npy")
os.makedirs(os.path.dirname(out), exist_ok=True)
if os.path.exists(out) and "--force" not in sys.argv:
    print("exists", name); sys.exit(0)
t0 = time.time()
train = load_targets("train")[: spec.get("limit", 600)]
book = train_book(train, spec.get("Ns", [6, 12, 24, 48]), spec["bw"], spec["bh"], spec["lay"], spec.get("loss", {}), K=spec.get("K", 90), iters=spec.get("iters", 8), log=lambda m: print(name, m, flush=True))
np.save(out, book)
json.dump(spec, open(out.replace(".npy", ".json"), "w"))
print(name, "done", round(time.time() - t0), "s", flush=True)
