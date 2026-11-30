"""Puts the Opus judges' scores from the five blind line-ups on one scale.

Scores are only comparable inside a line-up: the same placeholder was scored lower when it sat beside better ones.
Model: score = method + line-up offset (least squares over every individual judge score, offsets sum to zero).
Methods that appear in several line-ups tie the scale together.   python3 adjust.py  -> adjusted.json
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
obs = []
for name in ("scores-round1-opus.json", "scores-round2-opus.json", "scores-round3-opus.json"):
    p = os.path.join(HERE, name)
    if not os.path.exists(p):
        continue
    for s in json.load(open(p)):
        for v in s["scores"]:
            obs.append((s["id"], f'{name[7:13]}-{s["tier"]}', v))
methods = sorted({o[0] for o in obs})
lineups = sorted({o[1] for o in obs})
m = {k: 0.0 for k in methods}
off = {k: 0.0 for k in lineups}
for _ in range(2000):
    for k in methods:
        v = [s - off[l] for i, l, s in obs if i == k]
        m[k] = sum(v) / len(v)
    for k in lineups:
        v = [s - m[i] for i, l, s in obs if l == k]
        off[k] = sum(v) / len(v)
    mean = sum(off.values()) / len(off)
    for k in off:
        off[k] -= mean
out = {"offsets": off, "methods": {}}
for k in methods:
    raw = {}
    for i, l, s in obs:
        if i == k:
            raw.setdefault(l, []).append(s)
    out["methods"][k] = {"adjusted": round(m[k], 2), "judges": sum(len(v) for v in raw.values()), "byLineup": {l: round(sum(v) / len(v), 2) for l, v in raw.items()}}
json.dump(out, open(os.path.join(HERE, "adjusted.json"), "w"), indent=1)
if __name__ == "__main__":
    print({k: round(v, 2) for k, v in off.items()})
    for k, v in sorted(out["methods"].items(), key=lambda kv: -kv[1]["adjusted"]):
        print(f'{v["adjusted"]:5.2f}  n={v["judges"]}  {k:40s} {v["byLineup"]}')
