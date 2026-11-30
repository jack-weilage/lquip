# font3: the "nodes" decoder font. COLRv1, no CSS filter.
#
# One character = a bw x bh patch of interpolation nodes. Every node paints its palette colour through a fixed
# alpha mask; glyphs are painted in text order with ordinary source-over, and the masks are shaped so that the
# result is exactly a (smoothstep-)bilinear interpolation of the node colours:
#
#        x <  node            x >= node
#   y <  node   Q1  u*v         Q2  v(1-u')/(1-u'v)     u, v: ramps rising towards the node
#   y >= node   Q3  u           Q4  1                   u': ramp of the next node to the right
#
# Q2 is not separable, so it is summed from K separable terms: sum_k (1-u')u'^k * v^(k+1). The mask is a PLUS-sum
# of (x gradient SRC_IN y gradient) terms over one square, so no two antialiased edges ever meet inside it.
# In patches taller than one row the paint order across patch boundaries differs, and two cells get other masks:
#   first column, not the last row:  Q3 = u(1-v')/(1-uv')   (the cell below-left was painted earlier)
#   last column, not the first row:  Q2 = v                 (the cell above-right is painted later)
#
#   python3 mkfont.py <spec.json> <out.ttf>      spec: { bw, bh, palette:[[r,g,b]..], book:[[palette index]*cells]*K,
#                                                         chars:[..], ramp:"smooth"|"linear"|"mix", terms:K }
import json
import sys

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables import otTables as ot

UPM = 1200
PF = ot.PaintFormat
CM = ot.CompositeMode


def ramp(u, kind):
    u = min(1.0, max(0.0, u))
    if kind == "linear":
        return u
    sm = u * u * (3 - 2 * u)
    return sm if kind == "smooth" else 0.5 * u + 0.5 * sm


def rect(x0, y0, x1, y1):
    p = TTGlyphPen(None)
    p.moveTo((x0, y0)); p.lineTo((x0, y1)); p.lineTo((x1, y1)); p.lineTo((x1, y0)); p.closePath()
    return p.glyph()


def mask_terms(q2, q3, kind, K):
    """List of (xl, xr, yt, yb): 1-D profiles on [0,1] for the left/right and top/bottom halves of the mask square."""
    s = lambda u: ramp(u, kind)
    zero, one = (lambda u: 0.0), (lambda u: 1.0)
    terms = []
    if q2 == "v" and q3 == "u":  # fully separable
        return [(s, one, s, one)]
    if q3 == "u":  # standard cell: rows below the node line come along with the same x profiles
        terms.append((s, lambda u: 1 - s(u), s, one))
        for k in range(1, K):
            terms.append((zero, (lambda u, k=k: (1 - s(u)) * s(u) ** k), (lambda v, k=k: s(v) ** (k + 1)), one))
        terms.append((zero, lambda u: s(u) ** K, zero, one))
        return terms
    # q3 is the series: build the top half and the bottom half separately
    if q2 == "v":
        terms.append((s, one, s, zero))
    else:
        terms.append((s, lambda u: 1 - s(u), s, zero))
        for k in range(1, K):
            terms.append((zero, (lambda u, k=k: (1 - s(u)) * s(u) ** k), (lambda v, k=k: s(v) ** (k + 1)), zero))
    for k in range(K):
        terms.append(((lambda u, k=k: s(u) ** (k + 1)), zero, zero, (lambda v, k=k: (1 - s(v)) * s(v) ** k)))
    terms.append((zero, one, zero, one))
    return terms


def color_line(first, second, steps=12):
    """Stops for a profile over the whole square: `first` on [0,.5], `second` on [.5,1], hard stop in the middle."""
    stops = []
    for i in range(steps + 1):
        stops.append((0.5 * i / steps, first(i / steps)))
    for i in range(steps + 1):
        stops.append((0.5 + 0.5 * i / steps, second(i / steps)))
    # drop interior stops of constant runs
    out = []
    for i, st in enumerate(stops):
        if 0 < i < len(stops) - 1 and abs(stops[i - 1][1] - st[1]) < 1e-9 and abs(stops[i + 1][1] - st[1]) < 1e-9:
            continue
        out.append(st)
    return {"ColorStop": [{"StopOffset": o, "PaletteIndex": 0, "Alpha": a} for o, a in out], "Extend": "pad"}


def build(spec, out):
    bw, bh, K = spec["bw"], spec["bh"], spec.get("terms", 4)
    kind = spec.get("ramp", "smooth")
    palette, book, chars = spec["palette"], spec["book"], spec["chars"]
    cell = UPM // bh
    adv = cell * bw
    bleed = 24
    # the mask square in its own coordinates: node at (0, 0), x right, y up; top half is y > 0
    R = (-cell, -cell - bleed, cell + bleed, cell)
    box = (-cell, -cell - bleed, adv + cell + bleed, UPM + cell)
    # "bb" is never drawn. Skia culls text against the font-wide bounding box in `head` (the union of the glyf
    # outlines), not against COLR clip boxes, so one outline has to span everything a character can paint:
    # without it, whole lines and tile edges go missing.
    order = [".notdef", "sq", "bb"]
    glyf = {".notdef": TTGlyphPen(None).glyph(), "sq": rect(*R), "bb": rect(*box)}
    color = {}

    def grad_x(xl, xr):
        return {"Format": PF.PaintGlyph, "Glyph": "sq", "Paint": {"Format": PF.PaintLinearGradient, "ColorLine": color_line(xl, xr), "x0": -cell, "y0": 0, "x1": cell, "y1": 0, "x2": -cell, "y2": 100}}

    def grad_y(yt, yb):  # from the top (y = +cell) down to the bottom (y = -cell)
        return {"Format": PF.PaintGlyph, "Glyph": "sq", "Paint": {"Format": PF.PaintLinearGradient, "ColorLine": color_line(yt, yb), "x0": 0, "y0": cell, "x1": 0, "y1": -cell, "x2": 100, "y2": cell}}

    def mask(q2, q3):
        paint = None
        for xl, xr, yt, yb in mask_terms(q2, q3, kind, K):
            term = {"Format": PF.PaintComposite, "CompositeMode": CM.SRC_IN, "SourcePaint": grad_x(xl, xr), "BackdropPaint": grad_y(yt, yb)}
            paint = term if paint is None else {"Format": PF.PaintComposite, "CompositeMode": CM.PLUS, "SourcePaint": term, "BackdropPaint": paint}
        return paint

    types = {}
    for b in range(bh):
        for a in range(bw):
            q3 = "series" if (a == 0 and b < bh - 1) else "u"
            q2 = "v" if (a == bw - 1 and b >= 1) else "f"
            types[(a, b)] = (q2, q3)
    for n, ty in enumerate(sorted(set(types.values()))):
        name = f"m{n}"
        order.append(name); glyf[name] = TTGlyphPen(None).glyph()
        color[name] = mask(*ty)
        types = {k: (name if v == ty else v) for k, v in types.items()}

    def layer(a, b, pal):
        # diagnostics only (wrong pictures): what one cell costs to raster without compositing layers
        if spec.get("probe") == "solid":
            return {"Format": PF.PaintTranslate, "Paint": {"Format": PF.PaintGlyph, "Glyph": "sq", "Paint": {"Format": PF.PaintSolid, "PaletteIndex": pal + 1, "Alpha": 1.0}}, "dx": a * cell, "dy": UPM - b * cell}
        if spec.get("probe") == "gradient":
            line = {"ColorStop": [{"StopOffset": 0, "PaletteIndex": pal + 1, "Alpha": 0.0}, {"StopOffset": 0.5, "PaletteIndex": pal + 1, "Alpha": 1.0}], "Extend": "pad"}
            g1 = {"Format": PF.PaintGlyph, "Glyph": "sq", "Paint": {"Format": PF.PaintLinearGradient, "ColorLine": line, "x0": -cell, "y0": 0, "x1": cell, "y1": 0, "x2": -cell, "y2": 100}}
            return {"Format": PF.PaintTranslate, "Paint": g1, "dx": a * cell, "dy": UPM - b * cell}
        inner = {"Format": PF.PaintComposite, "CompositeMode": CM.SRC_IN,
                 "SourcePaint": {"Format": PF.PaintGlyph, "Glyph": "sq", "Paint": {"Format": PF.PaintSolid, "PaletteIndex": pal + 1, "Alpha": 1.0}},
                 "BackdropPaint": {"Format": PF.PaintColrGlyph, "Glyph": types[(a, b)]}}
        return {"Format": PF.PaintTranslate, "Paint": inner, "dx": a * cell, "dy": UPM - b * cell}

    cmap = {}
    by_char = dict(zip(chars, book))
    for code in range(0x21, 0x7F):
        ch = chr(code)
        name = f"c{code:02X}"
        order.append(name); glyf[name] = TTGlyphPen(None).glyph(); cmap[code] = name
        if ch in by_char:
            entry = by_char[ch]
            color[name] = {"Format": PF.PaintColrLayers, "Layers": [layer(a, b, entry[b * bw + a]) for b in range(bh) for a in range(bw)]}
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyf)
    fb.setupHorizontalMetrics({g: (adv, R[0] if g in ("sq", "bb") else 0) for g in order})
    fb.setupHorizontalHeader(ascent=UPM, descent=0)
    fb.setupOS2(sTypoAscender=UPM, sTypoDescender=0, sTypoLineGap=0, usWinAscent=UPM, usWinDescent=0)
    fb.setupNameTable({"familyName": "q", "styleName": "r"})
    fb.setupPost(keepGlyphNames=False)
    fb.setupCOLR(color, clipBoxes={g: box for g in color if g.startswith("c")} | {g: R for g in color if g.startswith("m")})
    fb.setupCPAL([[(0, 0, 0, 1)] + [(r / 255, g / 255, b / 255, 1) for r, g, b in palette]])
    fb.save(out)
    fb.font.flavor = "woff2"
    fb.font.save(out.replace(".ttf", ".woff2"))


if __name__ == "__main__":
    build(json.load(open(sys.argv[1])), sys.argv[2])
