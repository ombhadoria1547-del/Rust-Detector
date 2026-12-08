"""Estimate rust % from one or more readings of the same sample.
usage: python predict.py ex_re ex_im ey_re ey_im angle [ex_re ex_im ey_re ey_im angle ...]"""
import sys
from model_v3 import RustModelV3
def predict(*vals):
    v = list(map(float, vals)); assert len(v) % 5 == 0, "give 5 numbers per reading"
    rd = [(complex(v[i], v[i + 1]), complex(v[i + 2], v[i + 3]), v[i + 4]) for i in range(0, len(v), 5)]
    o = RustModelV3().predict(rd)
    return {k: o[k] for k in ("rust", "low", "high", "group", "n_readings", "typical_error")}
if __name__ == "__main__":
    print(predict(*sys.argv[1:]))
