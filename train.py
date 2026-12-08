"""Train and validate the rust-% models.

Models
  single_angle : (Ex, Ey, angle) -> rust %    [one measurement, what the planned website takes]
  sweep        : Ex, Ey at all 99 angles -> rust %   [full angular scan, more accurate]
Validation: rust-block CV. Rust levels are cut into 2%-wide blocks, blocks are dealt
into 5 folds, so every test rust level is >=1% away from any training level of the same
fold boundary and neighbouring 0.1% steps (nearly identical fields) never leak.
Leave-one-file-out is reported as a second check.
"""
import json, time, numpy as np, joblib
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.decomposition import PCA
from sklearn.pipeline import make_pipeline
from features import make_features, load_table, FEATURE_NAMES

GA, GB = [1, 2, 3, 4, 6, 10], [5, 7, 8, 9]
rng = np.random.default_rng(0)
def hgb(loss="squared_error", q=None):
    kw = dict(max_iter=400, learning_rate=0.1, max_leaf_nodes=63, random_state=0)
    return HistGradientBoostingRegressor(loss=loss, quantile=q, **kw) if q else HistGradientBoostingRegressor(**kw)
def sub(idx, n=300_000): return idx if len(idx) <= n else rng.choice(idx, n, replace=False)
def summarize(err, y, f, lo=None, hi=None):
    out = {"MAE": float(err.mean()), "RMSE": float(np.sqrt((err**2).mean())), "median_AE": float(np.median(err)),
           "within_5pct": float((err <= 5).mean()), "within_10pct": float((err <= 10).mean()),
           "MAE_groupA": float(err[np.isin(f, GA)].mean()), "MAE_groupB": float(err[np.isin(f, GB)].mean()),
           "MAE_by_rust_decile": {f"{a}-{a+10}": float(err[(y >= a) & (y < a + 10 + (a == 90))].mean()) for a in range(0, 100, 10)}}
    if lo is not None: out["interval_80_coverage"] = float(((y >= lo) & (y <= hi)).mean()); out["interval_80_mean_width"] = float((hi - lo).mean())
    return out

T = load_table(); X = make_features(T["ex"], T["ey"], T["angle"]); y = T["rust"]; f = T["file"]
blk = np.floor(y / 2).astype(int) % 5
report = {"data": {"files": 10, "angles_used": int(len(T["angles"])), "rust_levels_used": int(len(T["rust_levels"])),
                   "rows": int(len(y)), "notes": "dropped 360° row (=0°) and rust 0.1%/99.9% columns (duplicates of 0%/100%)"}}

# ---------- single-angle model ----------
t = time.time(); P = np.zeros(len(y)); LO = np.zeros(len(y)); HI = np.zeros(len(y)); Pm = np.full(len(y), np.nan)
for k in range(5):
    te = blk == k; tr = sub(np.where(~te)[0])
    P[te] = hgb().fit(X[tr], y[tr]).predict(X[te])
    LO[te] = hgb("quantile", 0.1).fit(X[tr], y[tr]).predict(X[te]); HI[te] = hgb("quantile", 0.9).fit(X[tr], y[tr]).predict(X[te])
    Pm[te] = y[~te].mean()
P = np.clip(P, 0, 100); LO, HI = np.clip(np.minimum(LO, HI), 0, 100), np.clip(np.maximum(LO, HI), 0, 100)
report["single_angle"] = {"rust_block_cv": summarize(np.abs(P - y), y, f, LO, HI),
                          "baseline_predict_mean": summarize(np.abs(Pm - y), y, f)}
lofo = {}
for k in range(1, 11):
    te = f == k; tr = sub(np.where(~te)[0]); lofo[k] = float(np.abs(np.clip(hgb().fit(X[tr], y[tr]).predict(X[te]), 0, 100) - y[te]).mean())
report["single_angle"]["leave_one_file_out_MAE"] = lofo
print("single-angle CV done in %.0fs" % (time.time() - t), json.dumps(report["single_angle"]["rust_block_cv"], indent=1), flush=True)
np.savez_compressed("reports/single_angle_cv_predictions.npz", y=y, pred=P, lo=LO, hi=HI, file_id=f, angle=T["angle"])

# ---------- sweep model ----------
Ex, Ey, r = T["Ex"], T["Ey"], T["rust_levels"]; nF, nA, nR = Ex.shape
S = np.concatenate([Ex.real, Ex.imag, Ey.real, Ey.imag], axis=1).transpose(0, 2, 1).reshape(nF * nR, -1)
ys = np.tile(r, nF); fs = np.repeat(np.arange(1, nF + 1), nR); bs = np.floor(ys / 2).astype(int) % 5
mk = lambda: make_pipeline(PCA(40, random_state=0), HistGradientBoostingRegressor(max_iter=500, random_state=0))
Ps = np.zeros(len(ys))
for k in range(5):
    te = bs == k; Ps[te] = mk().fit(S[~te], ys[~te]).predict(S[te])
report["sweep"] = {"rust_block_cv": summarize(np.abs(np.clip(Ps, 0, 100) - ys), ys, fs)}
print("sweep CV", json.dumps(report["sweep"]["rust_block_cv"], indent=1), flush=True)

# ---------- final fits on all data ----------
allidx = sub(np.arange(len(y)), 600_000)
final = {"point": hgb().fit(X[allidx], y[allidx]), "q10": hgb("quantile", 0.1).fit(X[allidx], y[allidx]),
         "q90": hgb("quantile", 0.9).fit(X[allidx], y[allidx]), "feature_names": FEATURE_NAMES}
joblib.dump(final, "models/single_angle_model.joblib")
joblib.dump({"model": mk().fit(S, ys), "angles": T["angles"], "layout": "[Ex.re(99), Ex.im(99), Ey.re(99), Ey.im(99)]"},
            "models/sweep_model.joblib")
json.dump(report, open("reports/metrics.json", "w"), indent=2)
print("saved models/ and reports/metrics.json")
