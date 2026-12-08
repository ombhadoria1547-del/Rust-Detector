"""Calibrate the v3 multi-angle model on held-out samples and save models/v3_calibration.json.
Held-out = the sample's own file AND every rust level within ±1% of its true rust are hidden from the match
(a new physical sample at a rust level the model has not seen)."""
import json, numpy as np
from model_v3 import RustModelV3
m = RustModelV3(calib="__none__"); rng = np.random.default_rng(7)
MS = [1, 2, 3, 4, 5, 8, 12, 25, 50, 99]; N = 400
calib, rows = {}, []
for g, files in m.groups.items():
    calib[g] = {}
    for M in MS:
        err = []
        for _ in range(N):
            f = int(rng.choice(files)); j = int(rng.integers(len(m.rust))); angs = rng.choice(len(m.angles), M, replace=False)
            rd = [(complex(*m.V[f - 1, a, j, :2]), complex(*m.V[f - 1, a, j, 2:]), float(m.angles[a])) for a in angs]
            d2 = m._match(rd, files, {"rust": float(m.rust[j]), "rust_band": 1.0, "file": f})
            err.append(abs(m._estimate(d2, M)[0] - m.rust[j]))
        e = np.array(err)
        calib[g][str(M)] = {"mae": float(e.mean()), "median": float(np.median(e)), "q80": float(np.percentile(e, 80)), "within5": float((e <= 5).mean()), "within10": float((e <= 10).mean()), "n": N}
        print(g, M, {k: round(v, 2) for k, v in calib[g][str(M)].items()}, flush=True)
json.dump(calib, open("models/v3_calibration.json", "w"), indent=1)
