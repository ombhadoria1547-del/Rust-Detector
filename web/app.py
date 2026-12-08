"""Rust detector website. Run:  python web/app.py   then open http://localhost:5000"""
import os, sys, json, numpy as np, joblib
from flask import Flask, jsonify, request, send_from_directory
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, ROOT); os.chdir(ROOT)
from features import load_table
from model_v2 import GROUP_FILES, interp_ref

app = Flask(__name__, static_folder="static", static_url_path="/static")
MODEL = joblib.load("models/rust_model_v2.joblib")
T = load_table(); EX, EY, RUST, ANG = T["Ex"], T["Ey"], T["rust_levels"], T["angles"]
CV = dict(np.load("reports/v2_cv_predictions.npz"))
CV_KEY = {(int(f), round(float(a), 4), round(float(r), 1)): i for i, (f, a, r) in enumerate(zip(CV["file_id"], CV["angle"], CV["y"]))}
GIDX = {g: [k - 1 for k in GROUP_FILES[g]] for g in (0, 1)}
GNAME = {0: "A", 1: "B"}

def group_stats(g):
    m = CV["group"] == g; y, p, lo, hi = CV["y"][m], CV["pred"][m], CV["lo"][m], CV["hi"][m]; e = np.abs(p - y)
    bins = np.arange(0, 101, 5); idx = np.clip(np.digitize(y, bins) - 1, 0, len(bins) - 2)
    rng = np.random.default_rng(1); s = rng.choice(len(y), 1500, replace=False)
    return {"files": GROUP_FILES[g], "mae": float(e.mean()), "rmse": float(np.sqrt((e ** 2).mean())), "median": float(np.median(e)),
            "within5": float((e <= 5).mean()), "within10": float((e <= 10).mean()),
            "coverage": float(((y >= lo) & (y <= hi)).mean()), "width": float((hi - lo).mean()),
            "bins": bins[:-1].tolist(), "bin_mae": [float(e[idx == b].mean()) for b in range(len(bins) - 1)],
            "scatter": {"true": y[s].round(2).tolist(), "pred": p[s].round(2).tolist()},
            "sensitivity": float(np.mean([np.linalg.norm(EY[k][:, -1] - EY[k][:, 0]) / np.linalg.norm(EY[k][:, 0]) for k in GIDX[g]]))}
STATS = {g: group_stats(g) for g in (0, 1)}
ALL_E = np.abs(CV["pred"] - CV["y"]); OVERALL = {"mae": float(ALL_E.mean()), "baseline_mae": 25.0, "rows": int(len(ALL_E))}

@app.get("/")
def index(): return send_from_directory(app.static_folder, "index.html")

@app.post("/api/predict")
def predict():
    d = request.get_json(force=True)
    try:
        ex = complex(float(d["ex_re"]), float(d["ex_im"])); ey = complex(float(d["ey_re"]), float(d["ey_im"])); a = float(d["angle"]) % 360
    except (KeyError, TypeError, ValueError):
        return jsonify(error="Enter numbers for all four field values and the angle."), 400
    if ex == 0 or ey == 0: return jsonify(error="Ex and Ey can't both be zero: the model needs a measured field."), 400
    o = MODEL.predict(ex, ey, a); g = int(o["group"][0]); p = float(o["rust_pct"][0]); st = STATS[g]
    b = min(int(p // 5), len(st["bin_mae"]) - 1)
    # how far the reading sits from anything in the dataset (in units of typical field size)
    F = np.stack([EX[GIDX[g]], EY[GIDX[g]]], -1)  # files, angles, rust, 2
    ai = int(np.argmin(np.abs(((ANG - a + 180) % 360) - 180)))
    d2 = np.abs(F[:, ai, :, 0] - ex) ** 2 + np.abs(F[:, ai, :, 1] - ey) ** 2
    scale = np.sqrt((np.abs(F[:, ai]) ** 2).sum(-1).mean())
    dist = float(np.sqrt(d2.min()) / scale)
    suspect = None
    if dist >= 0.12:   # look for a single mistyped value: match the other three against every file at this angle
        V = np.stack([EX[:, ai].real, EX[:, ai].imag, EY[:, ai].real, EY[:, ai].imag], -1)   # files, rust, 4
        x = np.array([ex.real, ex.imag, ey.real, ey.imag]); names = ["Ex real", "Ex imaginary", "Ey real", "Ey imaginary"]
        best = None
        for c in range(4):
            keep = [i for i in range(4) if i != c]
            dd = np.sqrt(((V[..., keep] - x[keep]) ** 2).sum(-1)) / scale
            k, j = np.unravel_index(dd.argmin(), dd.shape)
            if best is None or dd[k, j] < best[0]: best = (float(dd[k, j]), c, int(k), int(j))
        if best[0] < 0.01:
            _, c, k, j = best
            suspect = {"field": names[c], "entered": float(x[c]), "expected": float(V[k, j, c]), "file": k + 1, "rust": float(RUST[j]), "angle": float(ANG[ai])}
    return jsonify(suspect=suspect, rust=p, low=float(o["low_80"][0]), high=float(o["high_80"][0]), group=GNAME[g], group_id=g,
                   files=st["files"], typical_error=st["bin_mae"][b], group_mae=st["mae"],
                   distance=dist, nearest_rust=float(RUST[np.unravel_index(d2.argmin(), d2.shape)[1]]))

@app.get("/api/curve")
def curve():
    g = int(request.args.get("group", 0)); a = float(request.args.get("angle", 0)) % 360; sel = slice(None, None, 5)
    out = {"rust": RUST[sel].tolist()}
    for name, F in (("ex", EX), ("ey", EY)):
        vals = np.array([[interp_ref(ANG, F[k][:, j], a) for j in range(0, len(RUST), 5)] for k in GIDX[g]])
        mag = np.abs(vals)
        out[name] = {"mean": mag.mean(0).tolist(), "lo": mag.min(0).tolist(), "hi": mag.max(0).tolist()}
    return jsonify(out)

@app.get("/api/pattern")
def pattern():
    g = int(request.args.get("group", 0)); r = float(request.args.get("rust", 0)); j = int(np.argmin(np.abs(RUST - r)))
    return jsonify(angle=ANG.tolist(), ex=np.abs(EX[GIDX[g]][:, :, j]).mean(0).tolist(), ey=np.abs(EY[GIDX[g]][:, :, j]).mean(0).tolist(),
                   ex0=np.abs(EX[GIDX[g]][:, :, 0]).mean(0).tolist(), ey0=np.abs(EY[GIDX[g]][:, :, 0]).mean(0).tolist())

@app.get("/api/validation")
def validation(): return jsonify(groups={GNAME[g]: STATS[g] for g in (0, 1)}, overall=OVERALL)

@app.get("/api/sample")
def sample():
    rng = np.random.default_rng()
    f = int(request.args.get("file", rng.integers(1, 11))); r = request.args.get("rust"); ai = request.args.get("angle_index")
    j = int(np.argmin(np.abs(RUST - float(r)))) if r not in (None, "") else int(rng.integers(len(RUST)))
    ai = int(ai) if ai not in (None, "") else int(rng.integers(len(ANG)))
    ex, ey = EX[f - 1, ai, j], EY[f - 1, ai, j]; i = CV_KEY.get((f, round(float(ANG[ai]), 4), round(float(RUST[j]), 1)))
    return jsonify(file=f, rust=float(RUST[j]), angle=float(ANG[ai]), angle_index=ai, ex_re=ex.real, ex_im=ex.imag, ey_re=ey.real, ey_im=ey.imag,
                   heldout=None if i is None else {"pred": float(CV["pred"][i]), "low": float(CV["lo"][i]), "high": float(CV["hi"][i])})

@app.get("/api/meta")
def meta(): return jsonify(angles=ANG.tolist(), rust_min=float(RUST[0]), rust_max=float(RUST[-1]), files=list(range(1, 11)))

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)), debug=False)
