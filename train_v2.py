"""Train + validate the v2 model (same rust-block CV as train.py) and save models/rust_model_v2.joblib."""
import json, numpy as np, joblib
from sklearn.ensemble import HistGradientBoostingRegressor as H, HistGradientBoostingClassifier
from features import load_table, make_features
from model_v2 import GROUP_FILES, norm_features, interp_ref, RustModelV2
rng = np.random.default_rng(0)
T = load_table(); y, f, ang, ex, ey = T["rust"], T["file"], T["angle"], T["ex"], T["ey"]
grp = np.isin(f, GROUP_FILES[1]).astype(int); blk = np.floor(y / 2).astype(int) % 5
refs = {0: (T["Ex"][0][:, 0], T["Ey"][0][:, 0]), 1: (T["Ex"][4][:, 0], T["Ey"][4][:, 0])}
ex0 = np.where(grp == 1, interp_ref(T["angles"], refs[1][0], ang), interp_ref(T["angles"], refs[0][0], ang))
ey0 = np.where(grp == 1, interp_ref(T["angles"], refs[1][1], ang), interp_ref(T["angles"], refs[0][1], ang))
Xn = norm_features(ex, ey, ang, ex0, ey0); X = make_features(ex, ey, ang)
def reg(q=None): return H(loss="quantile", quantile=q, max_iter=400, max_leaf_nodes=63, random_state=0) if q else H(max_iter=400, max_leaf_nodes=63, random_state=0)
def fit3(idx): return {"point": reg().fit(Xn[idx], y[idx]), "q10": reg(0.1).fit(Xn[idx], y[idx]), "q90": reg(0.9).fit(Xn[idx], y[idx])}
def sub(idx, n): return idx if len(idx) <= n else rng.choice(idx, n, replace=False)
P, LO, HI, G = (np.zeros(len(y)) for _ in range(4))
for k in range(5):
    te = blk == k
    router = HistGradientBoostingClassifier(random_state=0).fit(*(lambda i: (X[i], grp[i]))(sub(np.where(~te)[0], 200000)))
    gp = router.predict(X[te]); G[te] = gp
    models = {g: fit3(sub(np.where(~te & (grp == g))[0], 300000)) for g in (0, 1)}
    tei = np.where(te)[0]
    for g in (0, 1):
        ii = tei[gp == g]; M = models[g]   # route by *predicted* group, normalise with that group's reference
        e0 = interp_ref(T["angles"], refs[g][0], ang[ii]); f0 = interp_ref(T["angles"], refs[g][1], ang[ii]); Xi = norm_features(ex[ii], ey[ii], ang[ii], e0, f0)
        P[ii], LO[ii], HI[ii] = (np.clip(M[q].predict(Xi), 0, 100) for q in ("point", "q10", "q90"))
LO, HI = np.minimum(LO, HI), np.maximum(LO, HI); e = np.abs(P - y)
res = {"MAE": e.mean(), "RMSE": np.sqrt((e**2).mean()), "median_AE": np.median(e), "within_5pct": (e <= 5).mean(), "within_10pct": (e <= 10).mean(),
       "MAE_groupA": e[grp == 0].mean(), "MAE_groupB": e[grp == 1].mean(), "router_accuracy": (G == grp).mean(),
       "interval_80_coverage": ((y >= LO) & (y <= HI)).mean(), "interval_80_mean_width": (HI - LO).mean()}
res = {k: float(v) for k, v in res.items()}; print(json.dumps(res, indent=1), flush=True)
np.savez_compressed("reports/v2_cv_predictions.npz", y=y, pred=P, lo=np.minimum(LO, P), hi=np.maximum(HI, P), file_id=f, angle=ang, group=grp, routed=G)
m = json.load(open("reports/metrics.json")); m["single_angle_v2_group_routed_ref_norm"] = {"rust_block_cv": res}; json.dump(m, open("reports/metrics.json", "w"), indent=2)
router = HistGradientBoostingClassifier(random_state=0).fit(*(lambda i: (X[i], grp[i]))(sub(np.arange(len(y)), 300000)))
final = RustModelV2(router, refs, T["angles"], {g: fit3(sub(np.where(grp == g)[0], 500000)) for g in (0, 1)})
joblib.dump(final, "models/rust_model_v2.joblib"); print("saved models/rust_model_v2.joblib")
