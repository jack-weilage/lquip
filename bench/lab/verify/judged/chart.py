"""Static SVG charts for the report: judged quality and holdout dE against wire bytes per image.

Imported by report.py. Colours are CSS custom properties defined by the page (--series-1..4, --ink, --muted,
--grid, --surface) so the charts follow the theme.
"""
import math

LADDERS = [
    # key, legend label, css colour token, method ids in ladder order
    ("font", "Font decoder (needs a wrapper)", "--series-1",
     ["lab-font2-n6", "lab-font2-n12", "lab-font2-n14", "lab-font2-n24", "lab-font2-n48", "lab-font2-n96"]),
    ("colour", "Several numbers, colour-first", "--series-2",
     ["lab-colour-s96-n6x5-blobs", "lab-colour-s103-blobs-w16", "lab-colour-s129-blobs", "lab-colour-s149-blobs-w16",
      "lab-colour-f199-blobs", "lab-colour-f265-blobs-w24"]),
    ("multi", "Several numbers, luma-led", "--series-3",
     ["lab-tchigh-s103-n10x7", "lab-tchigh-s149-n12x8", "lab-tchigh-f199-n12x8", "lab-tchigh-f265-n12x8"]),
    ("one", "One number, luma-led", "--series-4",
     ["lab-tclow-sep-d6", "lab-tclow-dct-d8", "lab-tclow-dct-d10", "lab-tclow-dct-d16"]),
]
POINTS = [
    # id, label, text-anchor, dx, dy
    ("baseline", "Shipped", "start", 9, 4),
    ("lab-enc20-cast", "New encoder", "start", 9, 4),
    ("lab-carriers-blob4x3", "4×3 colour grid", "start", 8, 17),
    ("lab-priorart-ref-datauri-webp-16", "16 px WebP data URI", "end", 4, 19),
]

W, H = 560, 380
ML, MR, MT, MB = 46, 128, 34, 44
X0, X1 = math.log(4), math.log(110)


def sx(v):
    return ML + (math.log(v) - X0) / (X1 - X0) * (W - ML - MR)


def chart(rows, value, ymin, ymax, yticks, ylabel, title_id, fmt="{:.1f}"):
    by = {r["id"]: r for r in rows}

    def sy(v):
        return MT + (ymax - v) / (ymax - ymin) * (H - MT - MB)

    def point(mid):
        r = by.get(mid)
        if not r:
            return None
        x = r.get("wire")
        y = value(r)
        if x is None or y is None:
            return None
        return (sx(x), sy(y), r, y)

    out = [f'<svg viewBox="0 0 {W} {H}" role="img" aria-labelledby="{title_id}" class="chart">']
    # grid and axes
    for t in yticks:
        y = sy(t)
        out.append(f'<line x1="{ML}" x2="{W - MR}" y1="{y:.1f}" y2="{y:.1f}" class="grid"/>')
        out.append(f'<text x="{ML - 8}" y="{y + 4:.1f}" text-anchor="end" class="tick">{t:g}</text>')
    for t in (5, 10, 20, 40, 80):
        x = sx(t)
        out.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="{H - MB}" y2="{H - MB + 5}" class="axis"/>')
        out.append(f'<text x="{x:.1f}" y="{H - MB + 19}" text-anchor="middle" class="tick">{t}</text>')
    out.append(f'<line x1="{ML}" x2="{W - MR}" y1="{H - MB}" y2="{H - MB}" class="axis"/>')
    out.append(f'<text x="{(ML + W - MR) / 2:.1f}" y="{H - 6}" text-anchor="middle" class="axis-label">compressed bytes per image (brotli, log scale)</text>')
    out.append(f'<text x="{ML - 34}" y="13" class="axis-label">{ylabel}</text>')

    ends = []
    for key, label, token, ids in LADDERS:
        pts = [p for p in (point(i) for i in ids) if p]
        if not pts:
            continue
        d = " ".join(f"{'M' if k == 0 else 'L'}{x:.1f},{y:.1f}" for k, (x, y, _, _) in enumerate(pts))
        out.append(f'<path d="{d}" fill="none" stroke="var({token})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>')
        for x, y, r, v in pts:
            tip = f'{r["label"]}|{fmt.format(v)}|{r["wire"]:.1f} B compressed, {r["raw"]:.0f} B raw'
            out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5" fill="var({token})" stroke="var(--surface)" stroke-width="2"/>')
            out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="13" fill="transparent" class="hit" tabindex="0" data-tip="{tip}" data-token="{token}"/>')
        ends.append([pts[-1][0], pts[-1][1], label, token])
    # direct labels at line ends, pushed apart vertically with leader lines when they would collide
    ends.sort(key=lambda e: e[1])
    placed = []
    for e in ends:
        y = e[1]
        if placed and y - placed[-1] < 26:
            y = placed[-1] + 26
        placed.append(y)
        e.append(y)
    for x, y0, label, token, y in ends:
        lx = W - MR + 10
        out.append(f'<line x1="{x + 7:.1f}" y1="{y0:.1f}" x2="{lx - 3}" y2="{y - 4:.1f}" class="leader"/>')
        words = label.split(" (")
        first = words[0].split(", ")
        out.append(f'<text x="{lx}" y="{y - 6:.1f}" class="series-label">{first[0]}</text>')
        rest = (", ".join(first[1:]) if len(first) > 1 else "") + (" (" + words[1] if len(words) > 1 else "")
        if rest:
            out.append(f'<text x="{lx}" y="{y + 7:.1f}" class="series-sub">{rest.strip()}</text>')
    for mid, label, anchor, dx, dy in POINTS:
        p = point(mid)
        if not p:
            continue
        x, y, r, v = p
        tip = f'{r["label"]}|{fmt.format(v)}|{r["wire"]:.1f} B compressed, {r["raw"]:.0f} B raw'
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5" fill="var(--muted)" stroke="var(--surface)" stroke-width="2"/>')
        out.append(f'<text x="{x + dx:.1f}" y="{y + dy:.1f}" text-anchor="{anchor}" class="point-label">{label}</text>')
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="13" fill="transparent" class="hit" tabindex="0" data-tip="{tip}" data-token="--muted"/>')
    out.append("</svg>")
    return "\n".join(out)


def legend():
    items = "".join(f'<li><span class="key" style="background:var({t})"></span>{label}</li>' for _, label, t, _ in LADDERS)
    return f'<ul class="legend">{items}<li><span class="key dot"></span>Single methods, labelled on the chart</li></ul>'
