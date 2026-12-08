"""Predict rust % from one measurement.  usage: python predict.py ex_re ex_im ey_re ey_im angle_deg"""
import sys, joblib, numpy as np
from features import make_features
def predict(ex_re, ex_im, ey_re, ey_im, angle, path="models/single_angle_model.joblib"):
    m = joblib.load(path); X = make_features([complex(ex_re, ex_im)], [complex(ey_re, ey_im)], [angle])
    p, lo, hi = (float(np.clip(m[k].predict(X)[0], 0, 100)) for k in ("point", "q10", "q90"))
    return {"rust_pct": p, "low_80": min(lo, hi), "high_80": max(lo, hi)}
if __name__ == "__main__":
    print(predict(*map(float, sys.argv[1:6])))
