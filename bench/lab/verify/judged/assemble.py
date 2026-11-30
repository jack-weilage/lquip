"""Assembles one table of the headline methods from the harness results, wire-cost runs, cost measurements and
blind-judge scores.   python3 bench/lab/verify/judged/assemble.py   -> summary.json + summary.md"""
import json, os, re, statistics, sys

HERE = os.path.dirname(os.path.abspath(__file__))
BENCH = os.path.join(HERE, "..", "..", "..")

METHODS = [
    # id, label, family, needs
    ("baseline", "Shipped decoder and encoder", "shipped", "bare img"),
    ("lab-enc20-cast", "Shipped format, new encoder", "shipped", "bare img"),
    ("lab-tclow-sep-d6", "Crossed gradients, 6 digits", "one", "bare img"),
    ("lab-tclow-dct-d8", "Transform codec, 8 digits", "one", "bare img"),
    ("lab-tclow-dct-d10", "Transform codec, 10 digits", "one", "bare img"),
    ("lab-critic-prog-p16-l15-f19", "Transform codec, variable length", "one", "bare img"),
    ("lab-tclow-dct-d16", "Transform codec, 16 digits", "one", "bare img"),
    ("lab-chroma-d16-cfl-mix", "16 digits + chroma-from-luma", "one", "bare img"),
    ("lab-chroma-d16-cfl-w12", "16 digits + chroma-from-luma, chroma-weighted", "one", "bare img"),
    ("lab-colour-d16-w24", "16 digits, colour-first allocation", "one", "bare img"),
    ("lab-tchigh-s103-n10x7", "2 numbers, 103 bits (filter)", "multi", "bare img"),
    ("lab-tchigh-s149-n12x8", "3 numbers, 149 bits (filter)", "multi", "bare img"),
    ("lab-tchigh-s149-n12x8-blobs", "3 numbers, 149 bits (gradients)", "multi", "bare img"),
    ("lab-tchigh-f199-n12x8", "4 numbers, 199 bits (filter)", "multi", "bare img"),
    ("lab-tchigh-f265-n12x8", "5 numbers, 265 bits (filter)", "multi", "bare img"),
    ("lab-tchigh-pcm170-n10x7-q4", "Plain node grid, 170 bits (filter)", "multi", "bare img"),
    ("lab-colour-s96-n6x5-blobs", "96 bits, colour-first (gradients)", "colour", "bare img"),
    ("lab-chromahi-s103-n10x7-p4x3-w16", "103 bits, colour-first (filter)", "colour", "bare img"),
    ("lab-colour-s103-blobs-w16", "103 bits, colour-first (gradients)", "colour", "bare img"),
    ("lab-colour-s129-blobs", "129 bits, colour-first (gradients)", "colour", "bare img"),
    ("lab-chromahi-s149-n12x8-p4x3-w16", "149 bits, colour-first (filter)", "colour", "bare img"),
    ("lab-colour-s149-blobs-w16", "149 bits, colour-first (gradients)", "colour", "bare img"),
    ("lab-colour-s149-blobs-w40", "149 bits, strongly colour-first (gradients)", "colour", "bare img"),
    ("lab-colour-s149-cells-w40", "149 bits, strongly colour-first (filter)", "colour", "bare img"),
    ("lab-colour-f199-blobs", "199 bits, colour-first (gradients)", "colour", "bare img"),
    ("lab-colour-f265-blobs-w24", "265 bits, colour-first (gradients)", "colour", "bare img"),
    ("lab-chromahi-f265-n12x8-p4x3-w16", "265 bits, colour-first (filter)", "colour", "bare img"),
    ("lab-chromahi-f265-n12x8-p5x4-w24", "265 bits, strongly colour-first (filter)", "colour", "bare img"),
    ("lab-carriers-blob4x3", "4x3 colour grid, 12-bit colours", "grid", "bare img"),
    ("lab-newcss-fngrid-4x3", "4x3 colour grid, 10-bit colours", "grid", "bare img"),
    ("lab-newcss-fngrid-6x4", "6x4 colour grid, 10-bit colours", "grid", "bare img"),
    ("lab-priorart-lumagrid-4x3-attr", "Luma grid 4x3 + one colour", "lumagrid", "bare img"),
    ("lab-priorart-lumagrid-5x4-51b", "Luma grid 5x4 + one colour", "lumagrid", "bare img"),
    ("lab-priorart-lumagrid-6x4-84b", "Luma grid 6x4 + one colour", "lumagrid", "bare img"),
    ("lab-priorart-lumagrid-8x6-180b", "Luma grid 8x6 + 2x2 colour", "lumagrid", "bare img"),
    ("lab-priorart-lumagrid-12x8-227b", "Luma grid 12x8 + 2x2 colour", "lumagrid", "bare img"),
    ("lab-font2-n6", "Font decoder, 6 characters", "font", "wrapper"),
    ("lab-font2-n12", "Font decoder, 12 characters", "font", "wrapper"),
    ("lab-font2-n14", "Font decoder, about 18 characters", "font", "wrapper"),
    ("lab-font2-n24", "Font decoder, 24 characters", "font", "wrapper"),
    ("lab-font2-n48", "Font decoder, 48 characters", "font", "wrapper"),
    ("lab-font2-n96", "Font decoder, 96 characters", "font", "wrapper"),
    ("lab-priorart-ref-datauri-webp-16", "16 px WebP data URI (reference)", "ref", "bare img"),
    ("oracle-grid-4x3", "Unquantised 4x3 colour grid (not CSS)", "oracle", "-"),
    ("oracle-grid-8x6", "Unquantised 8x6 colour grid (not CSS)", "oracle", "-"),
]

def load(path):
    try:
        return json.load(open(path))
    except Exception:
        return None

rerun = {(r["id"], r["corpus"]): r for r in load(os.path.join(HERE, "rerun.json")) or []}
frontier = load(os.path.join(BENCH, "lab", "tchigh", "frontier.json")) or {"corpora": {}}
wire = {}
for corpus, block in frontier["corpora"].items():
    for r in block["rows"]:
        if not r.get("wrapper") or True:
            wire.setdefault((r["id"], corpus), r)
for name in ("wire-round2.json", "wire-round3.json"):
    for r in load(os.path.join(HERE, name)) or []:
        if r.get("layout") in ("img", "picture"):
            wire[(r["id"], "corpus")] = r

# cost: style recalc per element with unique payloads (µs), from the perf audit and the round-2 run
cost = {}
for name in ["perf-audit.json"]:
    for k, v in (load(os.path.join(HERE, name)) or {}).items():
        cost[k] = v
vals = {}
p = os.path.join(HERE, "perf-round2.out")
if os.path.exists(p):
    for line in open(p):
        m = re.match(r"n200 rep\d+ (\S+)\s+style\s+([\d.]+) \((\d+) el\).*rasterVisible\s+(\d+) cpu", line)
        if m and "ok=true" in line:
            vals.setdefault(m.group(1), []).append((float(m.group(2)) * 1000 / 200, float(m.group(4)) / 200))
for k, v in vals.items():
    cost.setdefault(k, {})
    cost[k]["recalc2"] = statistics.median(x[0] for x in v)
    cost[k]["raster2"] = statistics.median(x[1] for x in v)

judges = {}
for name in sorted(os.listdir(HERE)):
    if name.startswith("scores-") and name.endswith(".json"):
        tag = name[7:-5]
        for s in load(os.path.join(HERE, name)):
            judges.setdefault(s["id"], {})[tag + ("-" + s["tier"] if "tier" in s else "")] = s

rows = []
for mid, label, family, needs in METHODS:
    row = {"id": mid, "label": label, "family": family, "needs": needs}
    for corpus in ("corpus", "holdout"):
        r = rerun.get((mid, corpus))
        if r is None:
            res = load(os.path.join(BENCH, "out", mid, "results.json" if corpus == "corpus" else "results.holdout.json"))
            if res:
                a = res["aggregate"]
                r = {"dE": a["dE"], "ssim": a["ssim"], "bytes": a["bytesMean"], "css": res["css"]}
        if r:
            row[corpus] = {"dE": round(r["dE"], 2), "ssim": round(r["ssim"], 3), "bytes": round(r["bytes"], 1)}
            if r.get("css"):
                row["cssBrotli"] = r["css"]["brotli"]
                row["cssRaw"] = r["css"]["raw"]
        w = wire.get((mid, corpus))
        if w and corpus in row:
            row[corpus]["br11"] = round(w["br11"], 1)
            row[corpus]["gz9"] = round(w["gz9"], 1)
            row[corpus]["raw"] = round(w["raw"], 1)
    row["cost"] = cost.get(mid) or cost.get(mid.replace("lab-", "")) or {}
    row["judged"] = {k: {"score": v["score"], "colour": v["colour"], "structure": v["structure"], "cleanliness": v["cleanliness"], "scores": v.get("scores")} for k, v in judges.get(mid, {}).items()}
    rows.append(row)
json.dump(rows, open(os.path.join(HERE, "summary.json"), "w"), indent=1)

def cell(v, f="{:.2f}"):
    return "-" if v is None else f.format(v)
tags = sorted({k for r in rows for k in r["judged"]})
head = ["method", "needs", "B/img", "wire B", "dE corpus", "dE holdout", "css br", "recalc µs"] + tags
lines = ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
for r in rows:
    c, h = r.get("corpus", {}), r.get("holdout", {})
    rec = r["cost"].get("recalc") or r["cost"].get("recalc2")
    lines.append("| " + " | ".join([r["label"] + " `" + r["id"] + "`", r["needs"], cell(c.get("bytes"), "{:.1f}"), cell(c.get("br11"), "{:.1f}"), cell(c.get("dE")), cell(h.get("dE")), cell(r.get("cssBrotli"), "{}"), cell(rec, "{:.0f}")] + [cell(r["judged"].get(t, {}).get("score"), "{:.1f}") for t in tags]) + " |")
open(os.path.join(HERE, "summary.md"), "w").write("\n".join(lines) + "\n")
print("\n".join(lines))
