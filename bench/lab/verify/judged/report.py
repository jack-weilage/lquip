"""Builds the research report page (HTML) from summary.json and the judge scores.

    python3 bench/lab/verify/judged/assemble.py && python3 bench/lab/verify/judged/report.py <out.html>
"""
import html, json, os, re, statistics, sys

import chart

HERE = os.path.dirname(os.path.abspath(__file__))
rows = json.load(open(os.path.join(HERE, "summary.json")))
by = {r["id"]: r for r in rows}


def load(name):
    p = os.path.join(HERE, name)
    return json.load(open(p)) if os.path.exists(p) else []


# ---- judge scores: every individual Opus score per method, across rounds ------------------------------------
opus = {}
for name in ("scores-round1-opus.json", "scores-round2-opus.json", "scores-round3-opus.json"):
    for s in load(name):
        opus.setdefault(s["id"], []).extend(s["scores"])
first = {s["id"]: s["scores"] for s in load("scores-round1-first.json")}
N_JUDGES = 8 + (3 if load("scores-round3-opus.json") else 0)


adjusted = json.load(open(os.path.join(HERE, "adjusted.json")))["methods"]


def judged(mid):
    """Opus score on the common scale (see adjust.py), clipped to 0-10."""
    a = adjusted.get(mid)
    return (min(10.0, max(0.0, a["adjusted"])), a["judges"]) if a else (None, 0)


# ---- style cost relative to the shipped decoder ---------------------------------------------------------------
def perf_file(path):
    vals = {}
    if not os.path.exists(path):
        return {}
    for line in open(path):
        m = re.match(r"n200 rep\d+ (\S+)\s+style\s+([\d.]+) \((\d+) el\) layout\s+([\d.]+)", line)
        if m and "ok=true" in line:
            vals.setdefault(m.group(1), []).append((float(m.group(2)) + float(m.group(4))) * 1000 / 200)
    med = {k: statistics.median(v) for k, v in vals.items()}
    base = med.get("baseline")
    return {k: v / base for k, v in med.items()} if base else {}


rel = {}
audit = load("perf-audit.json")
for k, v in audit.items():
    rel[k] = v["recalc"] / audit["baseline"]["recalc"]
for k in ("lab-font2-n24", "lab-font2-n96"):
    rel[k] = 116 / 533  # style plus layout, from the perf audit
for k in ("lab-font2-n6", "lab-font2-n12", "lab-font2-n14", "lab-font2-n48"):
    rel[k] = 116 / 533
for f in ("perf-round2.out", "perf-round3.out"):
    for k, v in perf_file(os.path.join(HERE, f)).items():
        rel.setdefault(k, v)

for r in rows:
    c = r.get("corpus", {})
    r["wire"] = c.get("br11")
    r["raw"] = c.get("bytes")
    r["score"], r["n"] = judged(r["id"])
    r["rel"] = rel.get(r["id"])

e = html.escape


def num(v, f="{:.1f}"):
    return "–" if v is None else f.format(v)


def cost_text(v):
    if v is None:
        return "–"
    return f"{v:.1f}×" if v < 9.95 else f"{v:.0f}×"


def meter(score):
    if score is None:
        return '<span class="na">not judged</span>'
    return f'<span class="meter" style="--v:{score * 10:.0f}%"><span></span></span><b>{score:.1f}</b>'


OPTIONS = [
    ("baseline", "What ships today", 'style="--lqip:174436"', "Six grey blobs over one base colour."),
    ("lab-enc20-cast", "Same format, new encoder", 'style="--lqip:…"', "No CSS or markup change. Searches all 2<sup>20</sup> payloads against a model of the decoder."),
    ("lab-tclow-dct-d8", "One number, 8 digits", 'l="35847208"', "Transform codec read with <code>attr()</code>. Mostly luma: colourful photos turn grey-brown."),
    ("lab-tclow-dct-d16", "One number, 16 digits", 'l="3646334173652918"', "The full 53 bits a CSS number holds exactly. Same colour weakness, 2.5× the style work."),
    ("lab-carriers-blob4x3", "4×3 colour grid, three numbers", 'l="112658779575414,2290846577501542,…"', "Twelve 12-bit colours, no transform. Small stylesheet, costs about what the shipped decoder does."),
    ("lab-colour-s96-n6x5-blobs", "Two numbers, colour-first", 'l="37539152426709,574806093357184"', "Transform codec with chroma weighted up, painted as 30 gradient blobs."),
    ("lab-colour-s149-blobs-w16", "Three numbers, colour-first", 'l="41258641123267,410964358255809,…"', "Same codec at 149 bits on 70 blobs."),
    ("lab-colour-f265-blobs-w24", "Five numbers, colour-first", 'l="--q(3736513955598017,…)"', "265 bits. The attribute is a CSS function call, so only for trusted markup."),
    ("lab-font2-n12", "Font decoder, about 10 characters", 'c="EBaCg?^R1"', "Each character selects a small colour patch from a 1.3 kB colour font. Needs a wrapper element."),
    ("lab-font2-n24", "Font decoder, 24 characters", 'e="BZ:]BCsMPBCsg?G:gC?1:tW?:"', "Judges split on this tier: 7–8 in two line-ups, 3.8 in a third. Needs a wrapper element and careful page conditions."),
    ("lab-priorart-ref-datauri-webp-16", "Reference: 16 px WebP data URI", 'style="background:url(data:image/webp;base64,…)"', "Not a CSS-only method. Shown for scale."),
]


def options_table():
    out = ['<div class="scroll"><table class="options"><thead><tr><th>Option</th><th>Travels with each image</th><th class="r">Bytes<br><small>raw / compressed</small></th><th>Judged<br><small>0–10, blind</small></th><th class="r">dE<br><small>held-out</small></th><th class="r">Stylesheet<br><small>brotli</small></th><th class="r">Style work<br><small>vs shipped</small></th></tr></thead><tbody>']
    for mid, name, markup, note in OPTIONS:
        r = by[mid]
        h = r.get("holdout", {})
        needs = '<span class="tag">wrapper</span>' if r["needs"] == "wrapper" else ""
        out.append(
            f'<tr><th scope="row"><span class="name">{name}</span> {needs}<span class="note">{note}</span></th>'
            f'<td><code class="payload">{e(markup)}</code></td>'
            f'<td class="r num">{num(r["raw"], "{:.0f}")} / {num(r["wire"], "{:.0f}")}</td>'
            f'<td class="judged">{meter(r["score"])}</td>'
            f'<td class="r num">{num(h.get("dE"), "{:.2f}")}</td>'
            f'<td class="r num">{num(r.get("cssBrotli"), "{:,} B") if r.get("cssBrotli") else "–"}</td>'
            f'<td class="r num">{cost_text(r["rel"])}</td></tr>'
        )
    out.append("</tbody></table></div>")
    return "\n".join(out)


def full_table():
    fams = [("shipped", "Shipped format"), ("one", "One number in an attribute"), ("multi", "Several numbers, luma-led"), ("colour", "Several numbers, colour-first"), ("grid", "Plain colour grids"), ("lumagrid", "Luma grid with one colour (first-round best)"), ("font", "Font decoder (wrapper element)"), ("ref", "References"), ("oracle", "References")]
    out = ['<div class="scroll"><table class="full"><thead><tr><th>Method</th><th class="r">Raw B</th><th class="r">Compressed B</th><th class="r">dE corpus</th><th class="r">dE held-out</th><th class="r">SSIM held-out</th><th class="r">Stylesheet</th><th class="r">Style work</th><th class="r">Judged</th><th class="r">Judges</th><th>Raw score by line-up</th></tr></thead><tbody>']
    seen = set()
    for fam, title in fams:
        group = [r for r in rows if r["family"] == fam]
        if not group:
            continue
        if title not in seen:
            out.append(f'<tr class="group"><th colspan="11">{title}</th></tr>')
            seen.add(title)
        for r in group:
            c, h = r.get("corpus", {}), r.get("holdout", {})
            a = adjusted.get(r["id"])
            raw = ", ".join(f"{v:.1f}" for v in a["byLineup"].values()) if a else "–"
            out.append(
                f'<tr><th scope="row">{e(r["label"])}<code>{r["id"]}</code></th>'
                f'<td class="r num">{num(r["raw"] if r["raw"] else None)}</td><td class="r num">{num(r["wire"])}</td>'
                f'<td class="r num">{num(c.get("dE"), "{:.2f}")}</td><td class="r num">{num(h.get("dE"), "{:.2f}")}</td><td class="r num">{num(h.get("ssim"), "{:.3f}")}</td>'
                f'<td class="r num">{num(r.get("cssBrotli"), "{:,}") if r.get("cssBrotli") else "–"}</td><td class="r num">{cost_text(r["rel"])}</td>'
                f'<td class="r num">{num(r["score"])}</td><td class="r num">{r["n"] or "–"}</td><td class="num">{raw}</td></tr>'
            )
    out.append("</tbody></table></div>")
    return "\n".join(out)


def s(mid):
    return by[mid]["score"]


def d(mid, corpus="holdout"):
    return by[mid][corpus]["dE"]


chart_judged = chart.chart(rows, lambda r: r["score"], 0, 10, [0, 2, 4, 6, 8, 10], "judged, 0–10", "c1t")
chart_de = chart.chart(rows, lambda r: r.get("holdout", {}).get("dE"), 4, 17, [4, 6, 8, 10, 12, 14, 16], "dE, lower is better", "c2t", "{:.2f}")

CSS = open(os.path.join(HERE, "report.css")).read()
BODY = open(os.path.join(HERE, "report.body.html")).read()

values = {
    "OPTIONS": options_table(),
    "FULL": full_table(),
    "CHART_JUDGED": chart_judged,
    "CHART_DE": chart_de,
    "LEGEND": chart.legend(),
    "N_JUDGES": str(N_JUDGES),
}
for mid, key in [("baseline", "base"), ("lab-enc20-cast", "enc"), ("lab-tclow-dct-d8", "d8"), ("lab-tclow-dct-d10", "d10"), ("lab-tclow-dct-d16", "d16"), ("lab-carriers-blob4x3", "grid"), ("lab-colour-s96-n6x5-blobs", "c96"), ("lab-colour-s103-blobs-w16", "c103"), ("lab-tchigh-s103-n10x7", "l103"), ("lab-colour-s129-blobs", "c129"), ("lab-colour-s149-blobs-w16", "c149"), ("lab-tchigh-s149-n12x8", "l149"), ("lab-colour-f199-blobs", "c199"), ("lab-colour-f265-blobs-w24", "c265"), ("lab-chromahi-f265-n12x8-p5x4-w24", "c265f"), ("lab-tchigh-f265-n12x8", "l265"), ("lab-font2-n12", "f12"), ("lab-font2-n14", "f14"), ("lab-font2-n24", "f24"), ("lab-font2-n48", "f48"), ("lab-font2-n96", "f96"), ("lab-priorart-ref-datauri-webp-16", "webp"), ("oracle-grid-4x3", "o43"), ("oracle-grid-8x6", "o86"), ("lab-tclow-sep-d6", "sep")]:
    r = by[mid]
    values[f"{key}.s"] = num(r["score"])
    values[f"{key}.dc"] = num(r.get("corpus", {}).get("dE"), "{:.2f}")
    values[f"{key}.dh"] = num(r.get("holdout", {}).get("dE"), "{:.2f}")
    values[f"{key}.raw"] = num(r["raw"], "{:.0f}")
    values[f"{key}.wire"] = num(r["wire"], "{:.0f}")
    values[f"{key}.rel"] = cost_text(r["rel"])


def fill(text):
    def sub(m):
        k = m.group(1)
        if k not in values:
            raise KeyError(k)
        return values[k]
    return re.sub(r"\{\{([\w.]+)\}\}", sub, text)


page = f"<title>lquip Placeholder Study</title>\n<meta name=\"claude:viewport-fit-sides\" content=\"cover\">\n<link rel=\"stylesheet\" href=\"https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600&family=JetBrains+Mono:wght@400;500&display=swap\">\n<style>\n{CSS}\n</style>\n{fill(BODY)}\n"
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "report.html")
open(out, "w").write(page)
print("wrote", out, len(page), "bytes")
