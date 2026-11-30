# Unblinds the judges' JSON (small-*.json, medium-*.json) with key.json into scores.json and prints a table.
import json, glob, os
H = os.path.dirname(os.path.abspath(__file__))
key = json.load(open(os.path.join(H, "key.json")))
out = {}
for tier in key:
    js = [json.load(open(f)) for f in sorted(glob.glob(os.path.join(H, f"{tier}-*.json")))]
    rows = []
    for letter, mid in key[tier].items():
        c = [j["columns"][letter] for j in js]
        m = lambda k: sum(x[k] for x in c) / len(c)
        rows.append(dict(id=mid, label=letter, judges=len(c), score=m("score"), scores=[x["score"] for x in c], colour=m("colour"), structure=m("structure"), cleanliness=m("cleanliness"), ranks=[j["ranking"].index(letter) + 1 for j in js], artefacts=[x["artefacts"] for x in c]))
    rows.sort(key=lambda r: -r["score"])
    out[tier] = rows
    print(f"\n{tier} line-up ({len(js)} judges)\n{'method':34s} score  [each]          colour struct clean  ranks")
    for r in rows:
        print(f"{r['id']:34s} {r['score']:5.2f}  {str(r['scores']):16s} {r['colour']:6.2f} {r['structure']:6.2f} {r['cleanliness']:5.2f}  {r['ranks']}")
json.dump(out, open(os.path.join(H, "scores.json"), "w"), indent=1)
