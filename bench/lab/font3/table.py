# Prints the critic's real-render metrics (bench/lab/critic/cache) for the given methods, both image sets.
#   python3 bench/lab/font3/table.py <id> ...
import json, os, sys
C = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "critic", "cache")
print(f"{'method':34s} {'B/img':>5s} | corpus: dE chroma cast  sat  spur trans | holdout: dE chroma cast  sat  spur trans")
for mid in sys.argv[1:]:
    line = f"{mid:34s}"
    for i, c in enumerate(("corpus", "holdout")):
        f = os.path.join(C, f"metrics-{mid}-{c}.json")
        if not os.path.exists(f): line += " | (not measured)"; continue
        o = json.load(open(f))["out"]; a = o["agg"]
        if i == 0: line += f" {o['bytes']:5.1f}"
        line += f" | {a['dE']:9.2f} {a['chroma']:6.2f} {a['cast']:4.2f} {a['sat']:4.2f} {a['spur']:5.2f} {a['trans']:5.2f}"
    print(line)
