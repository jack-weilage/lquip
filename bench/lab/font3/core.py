# font3 core: layouts, render bases, a smoothness-aware encoder and codebook training for the font-as-decoder
# carrier (one printable ASCII character = one bw x bh patch of colour cells drawn by a constant colour font).
#
# Two renderers share everything here because both are linear in the cell colours (in sRGB-encoded space):
#   "blur"   hard cells, then CSS filter:blur(sigma cells), edges renormalised (the font2 renderer)
#   "nodes"  each cell is a node of a smoothstep-bilinear interpolation painted by COLRv1 gradients, no filter.
#            Nodes sit on the left/top edge of the box: node i is at x = i pitches, the box is W-1+e pitches wide.
#
# The loss is quadratic in an opponent space (luma, 2 chroma) of the sRGB-encoded values:
#   sum_p |T(render - target)|^2_w  +  grad * sum_edges |T(d render - d target_blurred)|^2_w
# with chroma weighted by `cw`. The second term is the smoothness term: it charges for edges the (blurred) source
# does not have, which is what blotches and patch seams are.
import base64
import json
import math
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
ALPHABET = [chr(c) for c in range(0x21, 0x7F) if chr(c) not in '"&<>']  # 90 attribute-safe characters
NAMES = "abcdefghijklmnopqrstuvwxyz"  # attribute name <-> characters per row


def load_targets(name):
    with open(os.path.join(CACHE, f"targets-{name}.json")) as f:
        rows = json.load(f)
    out = []
    for r in rows:
        rgb = np.frombuffer(base64.b64decode(r["rgb"]), dtype=np.uint8).reshape(r["h"], r["w"], 3).astype(np.float64) / 255
        out.append({**r, "rgb": rgb})
    return out


# ---------- colour ----------
def srgb_to_oklab(rgb):
    c = np.clip(rgb, 0, 1)
    lin = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    l = np.cbrt(lin @ np.array([0.4122214708, 0.5363325363, 0.0514459929]))
    m = np.cbrt(lin @ np.array([0.2119034982, 0.6806995451, 0.1073969566]))
    s = np.cbrt(lin @ np.array([0.0883024619, 0.2817188376, 0.6299787005]))
    return np.stack([0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s], -1)


def oklab_to_srgb(lab):
    L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
    m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
    s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
    lin = np.stack([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s], -1)
    lin = np.clip(lin, 0, 1)
    return np.clip(np.where(lin > 0.0031308, 1.055 * lin ** (1 / 2.4) - 0.055, 12.92 * lin), 0, 1)


def delta_e(render, target):
    """Mean Oklab distance x100 (the harness's dE, on the encoder's 32 px grid)."""
    return float(np.mean(np.linalg.norm(srgb_to_oklab(render) - srgb_to_oklab(target), axis=-1)) * 100)


def opponent(cw):
    """3x3 matrix: sRGB-encoded -> (luma, cw*Cb, cw*Cr)."""
    y = np.array([0.299, 0.587, 0.114])
    return np.stack([y, cw * 0.564 * (np.array([0, 0, 1.0]) - y), cw * 0.713 * (np.array([1.0, 0, 0]) - y)])


# ---------- 1-D bases ----------
_erf = np.vectorize(math.erf)


def basis_blur(n, extent, length, s, sub=4):
    """n hard cells of width 1 blurred with a Gaussian of sigma s (cells), renormalised over the cells that exist.
    `extent` cells span the axis of `length` pixels. Returns (n, length)."""
    xc = ((np.arange(length)[:, None] + (np.arange(sub)[None, :] + 0.5) / sub) / length * extent).reshape(-1)
    i = np.arange(n)[:, None]
    w = 0.5 * (_erf((i + 1 - xc) / (s * math.sqrt(2))) - _erf((i - xc) / (s * math.sqrt(2))))
    w = w / w.sum(0, keepdims=True)
    return w.reshape(n, length, sub).mean(-1)


def ramp(u, kind):
    u = np.clip(u, 0, 1)
    if kind == "linear":
        return u
    if kind == "smooth":
        return u * u * (3 - 2 * u)
    if kind == "mix":  # halfway between linear and smoothstep
        return 0.5 * u + 0.5 * u * u * (3 - 2 * u)
    raise ValueError(kind)


def basis_nodes(n, extent, length, kind="smooth", sub=4):
    """n interpolation nodes at 0,1,..,n-1 pitches; the axis shows [0, extent] pitches. The last node holds flat."""
    xc = ((np.arange(length)[:, None] + (np.arange(sub)[None, :] + 0.5) / sub) / length * extent).reshape(-1)
    w = np.zeros((n, xc.size))
    for i in range(n):
        up = ramp(xc - (i - 1), kind) if i > 0 else np.ones_like(xc)
        down = 1 - ramp(xc - i, kind) if i < n - 1 else np.ones_like(xc)
        w[i] = np.where(xc < i, up, down)
    return w.reshape(n, length, sub).mean(-1)


# ---------- layouts ----------
class Layout:
    pass


def layout(t, N, bw, bh, kind="blur", sigma=0.85, e=0.35, rampk="smooth", ws=None):
    """Grid for a target: Ws x Hs characters of bw x bh cells. kind "blur" or "nodes"."""
    aspect = t["renderW"] / t["renderH"]
    g = Layout()
    g.kind, g.bw, g.bh = kind, bw, bh
    if kind == "blur":
        Ws = ws or max(1, round(math.sqrt(N * aspect * bh / bw)))
        W = Ws * bw
        rows = W / aspect
        Hs = math.ceil((rows - 0.05) / bh)
        g.extent_x = W
    else:
        def shape(Ws):
            W = Ws * bw
            ext = max(1.0, W - 1 + e)
            rows = ext / aspect
            return W, ext, rows, max(1, math.ceil((rows - 0.05) / bh))
        if ws is None:
            best = None
            for cand in range(1, 27):
                n = cand * shape(cand)[3]
                score = abs(math.log(n / N))
                if best is None or score < best[0] - 1e-9:
                    best = (score, cand)
            Ws = best[1]
        else:
            Ws = ws
        W, g.extent_x, rows, Hs = shape(Ws)
    H = Hs * bh
    g.Ws, g.Hs, g.W, g.H, g.rows = Ws, Hs, W, H, rows
    if kind == "blur":
        g.bx = basis_blur(W, W, t["w"], sigma)
        g.by = basis_blur(H, rows, t["h"], sigma)
    else:
        g.bx = basis_nodes(W, g.extent_x, t["w"], rampk)
        g.by = basis_nodes(H, rows, t["h"], rampk)
    # full basis: (P, H*W) with cell index j*W+i
    g.B = np.einsum("jy,ix->yxji", g.by, g.bx).reshape(t["h"] * t["w"], H * W)
    # cells of every symbol, row-major symbols, row-major cells inside
    cells = np.arange(H * W).reshape(H, W)
    g.sym = np.stack([cells[sj * bh:(sj + 1) * bh, si * bw:(si + 1) * bw].reshape(-1) for sj in range(Hs) for si in range(Ws)])
    return g


def box_blur_target(rgb, sigma_px):
    """Separable Gaussian blur with edge renormalisation."""
    if sigma_px <= 0:
        return rgb
    def k(n):
        x = np.arange(n)
        m = np.exp(-0.5 * ((x[:, None] - x[None, :]) / sigma_px) ** 2)
        return m / m.sum(1, keepdims=True)
    return np.einsum("ay,bx,yxc->abc", k(rgb.shape[0]), k(rgb.shape[1]), rgb)


# ---------- the quadratic problem ----------
_SYS = {}


def system(g, t, cw=1.0, grad=0.0, tblur=0.0, gblur=1.0):
    """Stacks data rows and gradient rows. Returns A (R, cells) and Y (R, 3) in opponent space, so that the loss of
    cell colours X (cells, 3, sRGB-encoded) is |A X T^t - Y|^2. A only depends on the layout, and is memoised on it
    together with the per-symbol blocks the encoder needs."""
    h, w = t["h"], t["w"]
    T = opponent(cw)
    lam = math.sqrt(grad)
    idx = np.arange(h * w).reshape(h, w)
    pairs = [(a.reshape(-1), b.reshape(-1)) for a, b in ((idx[:, 1:], idx[:, :-1]), (idx[1:, :], idx[:-1, :]))] if grad > 0 else []
    if getattr(g, "_grad", None) != grad:
        g.A = np.concatenate([g.B] + [lam * (g.B[a] - g.B[b]) for a, b in pairs])
        g.As = [np.ascontiguousarray(g.A[:, c]) for c in g.sym]
        g.Gs = np.stack([a.T @ a for a in g.As])
        g._grad = grad
    tgt = box_blur_target(t["rgb"], tblur).reshape(-1, 3)
    rowsY = [tgt @ T.T]
    if grad > 0:
        tg = box_blur_target(t["rgb"], gblur).reshape(-1, 3)
        rowsY += [lam * ((tg[a] - tg[b]) @ T.T) for a, b in pairs]
    return g.A, np.concatenate(rowsY), T


def solve_cells(A, Y, T, ridge=1e-4, iters=120):
    """Unquantised least-squares cell colours (cells, 3), sRGB-encoded, constrained to [0,1] (projected FISTA).
    A plain solve overshoots the gamut as soon as the renderer blurs, and clipping that afterwards is far from optimal."""
    n = A.shape[1]
    key = id(A)
    if key not in _SYS or _SYS[key][0] is not A:
        G = A.T @ A
        G = G + ridge * np.trace(G) / n * np.eye(n)
        _SYS[key] = (A, G, np.linalg.eigvalsh(G)[-1], np.linalg.inv(G))
    _, G, lmax, Gi = _SYS[key]
    TT = T.T @ T
    F = A.T @ Y @ T
    L = lmax * np.linalg.eigvalsh(TT)[-1]
    X = np.clip(Gi @ (A.T @ Y) @ np.linalg.inv(T).T, 0, 1)
    Z, tk = X.copy(), 1.0
    for _ in range(iters):
        Xn = np.clip(Z - (G @ Z @ TT - F) / L, 0, 1)
        tn = (1 + math.sqrt(1 + 4 * tk * tk)) / 2
        Z = Xn + (tk - 1) / tn * (Xn - X)
        X, tk = Xn, tn
    return X


def encode(g, A, Y, T, book, init=None, sweeps=8):
    """ICM over symbols on the quadratic loss. book: (K, cells_per_symbol, 3) sRGB-encoded. Returns idx (symbols,)."""
    K, q, _ = book.shape
    bo = book @ T.T  # opponent
    nS = g.sym.shape[0]
    As, Gs = g.As, g.Gs
    if init is None:
        # nearest codeword to the unquantised solution, cell by cell
        X = solve_cells(A, Y, T) @ T.T
        d = ((X[g.sym][:, None] - bo[None]) ** 2).sum((2, 3))  # (nS, K)
        init = d.argmin(1)
    idx = np.array(init).copy()
    cells = np.zeros((A.shape[1], 3))
    cells[g.sym.reshape(-1)] = bo[idx].reshape(-1, 3)
    R = Y - A @ cells
    for _ in range(sweeps):
        changed = 0
        for s in range(nS):
            d = bo - bo[idx[s]]  # (K, q, 3)
            lin = As[s].T @ R  # (q, 3)
            cost = -2 * np.einsum("kqc,qc->k", d, lin) + np.einsum("kqc,qr,krc->k", d, Gs[s], d)
            k = int(cost.argmin())
            if k != idx[s] and cost[k] < -1e-12:
                R -= As[s] @ d[k]
                idx[s] = k
                changed += 1
        if not changed:
            break
    return idx, float((R ** 2).sum())


_LAY = {}


def layout_cached(t, N, bw, bh, **lay):
    """layout() memoised on everything it depends on (images of one size share the basis)."""
    key = (t["w"], t["h"], t["renderW"], t["renderH"], N, bw, bh, tuple(sorted(lay.items())))
    if key not in _LAY:
        _LAY[key] = layout(t, N, bw, bh, **lay)
    return _LAY[key]


def refine_oklab(g, t, book, idx, cw=1.0, grad=0.0, gblur=1.0, sweeps=3):
    """A second ICM pass on a perceptual loss: sum of Oklab distances (chroma weighted by cw) plus `grad` times the
    same distance between the render's and the blurred target's pixel differences. Unlike the quadratic loss it is
    an L1 of norms, so it does not trade a few saturated pixels for many slightly better grey ones."""
    h, w = t["h"], t["w"]
    M = np.array([1.0, cw, cw])
    tl = srgb_to_oklab(t["rgb"]) * M
    tb = srgb_to_oklab(box_blur_target(t["rgb"], gblur)) * M
    cells = np.zeros((g.H * g.W, 3))
    cells[g.sym.reshape(-1)] = book[idx].reshape(-1, 3)
    cur = (g.B @ cells).reshape(h, w, 3)
    Bimg = g.B.reshape(h, w, -1)
    idx = idx.copy()
    boxes = []
    for s in range(g.sym.shape[0]):
        m = Bimg[:, :, g.sym[s]].sum(-1) > 2e-3
        ys, xs = np.where(m.any(1))[0], np.where(m.any(0))[0]
        boxes.append((max(0, ys[0] - 1), min(h, ys[-1] + 2), max(0, xs[0] - 1), min(w, xs[-1] + 2)))
    def loss(lab, y0, y1, x0, x1):  # lab: (K, hh, ww, 3) already weighted
        d = np.linalg.norm(lab - tl[y0:y1, x0:x1], axis=-1).sum((1, 2))
        if grad > 0:
            d += grad * np.linalg.norm((lab[:, :, 1:] - lab[:, :, :-1]) - (tb[y0:y1, x0 + 1:x1] - tb[y0:y1, x0:x1 - 1]), axis=-1).sum((1, 2))
            d += grad * np.linalg.norm((lab[:, 1:] - lab[:, :-1]) - (tb[y0 + 1:y1, x0:x1] - tb[y0:y1 - 1, x0:x1]), axis=-1).sum((1, 2))
        return d
    for _ in range(sweeps):
        changed = 0
        for s in range(g.sym.shape[0]):
            y0, y1, x0, x1 = boxes[s]
            Bs = Bimg[y0:y1, x0:x1][:, :, g.sym[s]]  # (hh, ww, q)
            cand = cur[None, y0:y1, x0:x1] + np.einsum("yxq,kqc->kyxc", Bs, book - book[idx[s]])
            k = int(loss(srgb_to_oklab(cand) * M, y0, y1, x0, x1).argmin())
            if k != idx[s]:
                cur[y0:y1, x0:x1] = cand[k]
                idx[s] = k
                changed += 1
        if not changed:
            break
    return idx


def render(g, book, idx, t):
    cells = np.zeros((g.H * g.W, 3))
    cells[g.sym.reshape(-1)] = book[idx].reshape(-1, 3)
    return (g.B @ cells).reshape(t["h"], t["w"], 3)


# ---------- codebook training ----------
def kmeans(v, k, iters=25, seed=7):
    rng = np.random.default_rng(seed)
    cents = [v[rng.integers(len(v))]]
    dmin = np.full(len(v), np.inf)
    while len(cents) < k:
        dmin = np.minimum(dmin, ((v - cents[-1]) ** 2).sum(1))
        cents.append(v[rng.choice(len(v), p=dmin / dmin.sum())])
    cents = np.array(cents)
    for _ in range(iters):
        d = (v ** 2).sum(1)[:, None] - 2 * v @ cents.T + (cents ** 2).sum(1)[None]
        a = d.argmin(1)
        for c in range(k):
            m = a == c
            if m.any():
                cents[c] = v[m].mean(0)
    return cents


def train_book(targets, Ns, bw, bh, lay, loss, K=90, iters=8, seed=7, log=print):
    """Generalised Lloyd through the renderer. lay/loss: kwargs for layout()/system().
    Start: k-means on the unquantised least-squares patches. Each iteration: encode everything (ICM), then solve
    jointly for all codewords (least squares on the same loss, assignments fixed)."""
    q = bw * bh
    T = opponent(loss.get("cw", 1.0))
    Ti = np.linalg.inv(T)
    probs = [(N, t) for N in Ns for t in targets]
    def prob(n):
        N, t = probs[n]
        g = layout_cached(t, N, bw, bh, **lay)
        A, Y, _ = system(g, t, **loss)
        return g, A, Y
    vecs = np.concatenate([(solve_cells(A, Y, T) @ T.T)[g.sym].reshape(g.sym.shape[0], -1) for g, A, Y in map(prob, range(len(probs)))])
    book = np.clip(kmeans(vecs, K, 20, seed).reshape(K, q, 3) @ Ti.T, 0, 1)
    idxs = [None] * len(probs)
    for it in range(iters):
        G = np.zeros((K * q, K * q))
        Bv = np.zeros((K * q, 3))
        total = 0.0
        count = np.zeros(K)
        for n in range(len(probs)):
            g, A, Y = prob(n)
            idx, err = encode(g, A, Y, T, book, init=idxs[n], sweeps=4 if it else 8)
            idxs[n] = idx
            total += err
            np.add.at(count, idx, 1)
            # Phi: column (k, cell-in-symbol) = sum of the basis columns of the symbols that use codeword k
            used, inv = np.unique(idx, return_inverse=True)
            Phi = np.zeros((A.shape[0], len(used) * q))
            for s in range(len(idx)):
                Phi[:, inv[s] * q:(inv[s] + 1) * q] += A[:, g.sym[s]]
            cols = (used[:, None] * q + np.arange(q)[None]).reshape(-1)
            G[np.ix_(cols, cols)] += Phi.T @ Phi
            Bv[cols] += Phi.T @ Y
        log(f"  lloyd {it}: loss {total / len(probs):.4f}  unused {int((count == 0).sum())}")
        if it == iters - 1:
            break
        prev = (book @ T.T).reshape(K * q, 3)
        reg = 1e-3 * np.trace(G) / (K * q)
        new = np.linalg.solve(G + reg * np.eye(K * q), Bv + reg * prev)
        book = np.clip(new.reshape(K, q, 3) @ Ti.T, 0, 1)
    return book


def palette_book(book, P, seed=3):
    """Quantises the codebook's colours to a shared P-colour palette (k-means in Oklab), 8 bit.
    Returns (palette (P,3) uint8, index book (K, q))."""
    K, q, _ = book.shape
    lab = srgb_to_oklab(book.reshape(-1, 3))
    if not P or P >= K * q:
        pal = np.round(book.reshape(-1, 3) * 255).astype(int)
        uniq, inv = np.unique(pal, axis=0, return_inverse=True)
        return uniq, inv.reshape(K, q)
    cents = kmeans(lab, P, 40, seed)
    cents = cents[np.argsort(cents[:, 0])]
    pal = np.round(oklab_to_srgb(cents) * 255).astype(int)
    plab = srgb_to_oklab(pal / 255)
    inv = ((lab[:, None] - plab[None]) ** 2).sum(-1).argmin(1)
    return pal, inv.reshape(K, q)


def sort_book(pal, ib):
    """Orders codewords by brightness (stable payloads across runs)."""
    order = np.argsort(pal[ib].sum((1, 2)), kind="stable")
    return ib[order]


def payload(g, idx):
    return NAMES[g.Ws - 1], "".join(ALPHABET[k] for k in idx)
