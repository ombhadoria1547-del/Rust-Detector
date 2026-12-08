"""Predict rust % from one measurement.  usage: python predict.py ex_re ex_im ey_re ey_im angle_deg"""
import sys, joblib
def predict(ex_re, ex_im, ey_re, ey_im, angle, path="models/rust_model_v2.joblib"):
    o = joblib.load(path).predict(complex(ex_re, ex_im), complex(ey_re, ey_im), angle)
    return {"rust_pct": float(o["rust_pct"][0]), "low_80": float(o["low_80"][0]), "high_80": float(o["high_80"][0]),
            "setup_group": "A (files 1,2,3,4,6,10)" if o["group"][0] == 0 else "B (files 5,7,8,9)"}
if __name__ == "__main__":
    print(predict(*map(float, sys.argv[1:6])))
