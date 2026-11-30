"""Collects blind-judge results from a workflow journal into scores-<tag>.json (unblinded with the given key).
   python3 collect.py <journal.jsonl> <key.json> <tag> <label-prefix>"""
import json, sys, os
journal, keyfile, tag, prefix = sys.argv[1:5]
HERE = os.path.dirname(os.path.abspath(__file__))
labels, res = {}, {}
for line in open(journal):
    o = json.loads(line)
    if o.get("type") == "started": labels[o["agentId"]] = o["label"]
    if o.get("type") == "result": res[labels[o["agentId"]]] = o["result"]
key = json.load(open(keyfile))
out, raw = [], {}
for tier, letters in key.items():
    js = [res[k] for k in sorted(res) if k.startswith(f"{prefix}{tier}-")]
    if not js: continue
    raw[tier] = [{"summary": j["summary"], "ranking": [letters[l] for l in j["ranking"] if l in letters], "nearTies": j["nearTies"]} for j in js]
    for L, mid in letters.items():
        cs = [c for j in js for c in j["columns"] if c["label"] == L]
        if not cs: continue
        mean = lambda k: sum(c[k] for c in cs) / len(cs)
        out.append({"id": mid, "tier": tier, "label": L, "judges": len(cs), "score": mean("score"), "scores": [c["score"] for c in cs], "colour": mean("colour"), "structure": mean("structure"), "cleanliness": mean("cleanliness"), "artefacts": [c["artefacts"] for c in cs]})
json.dump(out, open(os.path.join(HERE, f"scores-{tag}.json"), "w"), indent=1)
json.dump(raw, open(os.path.join(HERE, f"judges-{tag}.json"), "w"), indent=1)
print(tag, len(out), "columns", {t: len(v) for t, v in raw.items()})
