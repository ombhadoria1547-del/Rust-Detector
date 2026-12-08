"""Rust detector website. Run:  python web/app.py   then open http://localhost:5000"""
import os, sys, numpy as np
from flask import Flask, jsonify, request, send_from_directory
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, ROOT); os.chdir(ROOT)
from model_v3 import RustModelV3

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0


@app.after_request
def no_cache(resp):
    resp.headers["Cache-Control"] = "no-store"   # always serve the latest page after an update
    return resp
M = RustModelV3()
V, RUST, ANG = M.V, M.rust, M.angles
GIDX = {g: [f - 1 for f in fs] for g, fs in M.groups.items()}
NAMES = ["Ex real", "Ex imaginary", "Ey real", "Ey imaginary"]


def parse_readings(d):
    raw = d.get("readings") or [d]
    out = []
    for i, r in enumerate(raw):
        try:
            ex = complex(float(r["ex_re"]), float(r["ex_im"])); ey = complex(float(r["ey_re"]), float(r["ey_im"])); a = float(r["angle"]) % 360
        except (KeyError, TypeError, ValueError):
            raise ValueError(f"Reading {i + 1}: enter numbers for all four field values and the angle.")
        if ex == 0 and ey == 0: raise ValueError(f"Reading {i + 1}: Ex and Ey can't both be zero.")
        out.append((ex, ey, a))
    if len(out) > 120: raise ValueError("Use at most 120 readings per sample.")
    return out


def check_reading(ex, ey, a):
    """Distance of one reading from every recorded field at its angle, and a likely mistyped value if 3 of 4 match."""
    x = np.array([ex.real, ex.imag, ey.real, ey.imag]); best = None
    for g, files in M.groups.items():
        T = M.templates(files, a); dd = np.sqrt(((T - x) ** 2).sum(-1)).min() / M.scale[g]
        if best is None or dd < best[0]: best = (dd, g)
    dist = float(best[0]); suspect = None
    if dist >= 0.12:
        T = M.templates(list(range(1, 11)), a); cand = None
        for c in range(4):
            keep = [i for i in range(4) if i != c]
            dd = np.sqrt(((T[..., keep] - x[keep]) ** 2).sum(-1)) / M.scale["A"]
            k, j = np.unravel_index(dd.argmin(), dd.shape)
            if cand is None or dd[k, j] < cand[0]: cand = (float(dd[k, j]), c, int(k), int(j))
        if cand[0] < 0.01:
            _, c, k, j = cand
            suspect = {"field": NAMES[c], "entered": float(x[c]), "expected": float(T[k, j, c]), "file": k + 1, "rust": float(RUST[j])}
    return dist, suspect


@app.get("/")
def index(): return send_from_directory(app.static_folder, "index.html")


@app.post("/api/predict")
def predict():
    d = request.get_json(force=True)
    try: rd = parse_readings(d)
    except ValueError as e: return jsonify(error=str(e)), 400
    ho = d.get("holdout")   # {"file": f, "rust": r}: hide that file and rust ±1% to get an honest held-out answer
    ex = {"file": int(ho["file"]), "rust": float(ho["rust"]), "rust_band": 1.0} if ho else None
    o = M.predict(rd, exclude=ex)
    checks = [dict(zip(("distance", "suspect"), check_reading(*r))) for r in rd]
    return jsonify(**o, angles=[r[2] for r in rd], checks=checks, heldout=bool(ex))


@app.get("/api/curve")
def curve():
    g = request.args.get("group", "A"); a = float(request.args.get("angle", 0)) % 360
    T = M.templates(M.groups[g], a)[:, ::5]   # files, rust(every 0.5%), 4
    out = {"rust": RUST[::5].tolist()}
    for name, sl in (("ex", slice(0, 2)), ("ey", slice(2, 4))):
        mag = np.sqrt((T[..., sl] ** 2).sum(-1))
        out[name] = {"mean": mag.mean(0).tolist(), "lo": mag.min(0).tolist(), "hi": mag.max(0).tolist()}
    return jsonify(out)


@app.get("/api/pattern")
def pattern():
    g = request.args.get("group", "A"); j = int(np.argmin(np.abs(RUST - float(request.args.get("rust", 0)))))
    F = V[GIDX[g]]
    mag = lambda j, sl: np.sqrt((F[:, :, j, sl] ** 2).sum(-1)).mean(0).tolist()
    return jsonify(angle=ANG.tolist(), ex=mag(j, slice(0, 2)), ey=mag(j, slice(2, 4)), ex0=mag(0, slice(0, 2)), ey0=mag(0, slice(2, 4)))


@app.get("/api/calibration")
def calibration(): return jsonify(M.calib)


@app.get("/api/sample")
def sample():
    """Readings of one recorded sample: file, rust level, and n receivers (evenly spaced from a start receiver, or given)."""
    rng = np.random.default_rng()
    f = int(request.args.get("file") or rng.integers(1, 11)); r = request.args.get("rust")
    j = int(np.argmin(np.abs(RUST - float(r)))) if r not in (None, "") else int(rng.integers(len(RUST)))
    n = max(1, min(int(request.args.get("n", 1)), len(ANG)))
    start = request.args.get("start"); start = int(start) if start not in (None, "") else int(rng.integers(len(ANG)))
    idx = sorted({(start + round(i * len(ANG) / n)) % len(ANG) for i in range(n)})
    rows = [{"ex_re": V[f - 1, i, j, 0], "ex_im": V[f - 1, i, j, 1], "ey_re": V[f - 1, i, j, 2], "ey_im": V[f - 1, i, j, 3], "angle": float(ANG[i])} for i in idx]
    return jsonify(file=f, rust=float(RUST[j]), readings=rows)


@app.get("/api/field")
def field():
    """Ex, Ey of one file at one rust level around the ring, with the clean (0%) field of the same file."""
    f = int(request.args.get("file", 1)); j = int(np.argmin(np.abs(RUST - float(request.args.get("rust", 0)))))
    F = V[f - 1]
    pack = lambda jj: {k: F[:, jj, i].tolist() for i, k in enumerate(("ex_re", "ex_im", "ey_re", "ey_im"))}
    return jsonify(file=f, rust=float(RUST[j]), angle=ANG.tolist(), now=pack(j), clean=pack(0),
                   group="B" if f in M.groups["B"] else "A")


@app.get("/api/filecurve")
def filecurve():
    """Ex, Ey of one file at one receiver angle across every rust level (every 0.5%)."""
    f = int(request.args.get("file", 1)); a = float(request.args.get("angle", 0)) % 360
    T = M.templates([f], a)[0, ::5]
    return jsonify(rust=RUST[::5].tolist(), **{k: T[:, i].tolist() for i, k in enumerate(("ex_re", "ex_im", "ey_re", "ey_im"))})


@app.post("/api/mismatch")
def mismatch():
    """How well each recorded file fits the readings at every rust level: d(f, r) for the first m readings, m = 1..M."""
    d = request.get_json(force=True)
    try: rd = parse_readings(d)
    except ValueError as e: return jsonify(error=str(e)), 400
    g = M.predict(rd)["group"]; files = M.groups[g]; out = []
    for m in range(1, len(rd) + 1):
        d2 = M._match(rd[:m], files)
        out.append({"m": m, "files": files, "d": (np.sqrt(d2[:, ::5]) / M.scale[g]).tolist(),
                    "estimate": M.predict(rd[:m])["rust"]})
    return jsonify(group=g, rust=RUST[::5].tolist(), steps=out)


ACC = None
@app.get("/api/accuracy")
def accuracy():
    """Held-out test results saved by verify_website_v3.py (dataset samples answered with their own file and nearby rust hidden)."""
    global ACC
    if ACC is None:
        import csv
        def rows(path, keys):
            try:
                with open(path, encoding="utf-8") as fh: return [{k: (r[k] if k == "group" else float(r[k])) for k in keys} for r in csv.DictReader(fh)]
            except FileNotFoundError: return []
        ACC = {"single": rows("reports/website_verification_v3_single.csv", ["file", "group", "rust_true", "angle", "new_heldout", "new_err", "new_low", "new_high"]),
               "multi": rows("reports/website_verification_v3_multi.csv", ["file", "group", "rust_true", "n_receivers", "heldout", "err", "low", "high"]),
               "calibration": M.calib}
    return jsonify(ACC)


@app.get("/api/meta")
def meta(): return jsonify(angles=ANG.tolist(), files=list(range(1, 11)), groups=M.groups)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)), debug=False)
