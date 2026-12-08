"""Verify the running website against raw values read straight from the Excel files.
usage: python verify_website.py [n_per_file]   (website must be running on localhost:5000)"""
import sys, json, random, urllib.request, numpy as np, openpyxl, csv
from predict import predict as offline_predict
N = int(sys.argv[1]) if len(sys.argv) > 1 else 20
random.seed(2026)
cv = np.load("reports/v2_cv_predictions.npz")
cv_key = {(int(f), round(float(a), 4), round(float(r), 1)): i for i, (f, a, r) in enumerate(zip(cv["file_id"], cv["angle"], cv["y"]))}
def post(body):
    req = urllib.request.Request("http://127.0.0.1:5000/api/predict", json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))
rows = []
for k in range(1, 11):
    wx = openpyxl.load_workbook(f"E-Field Data/Ex_Field_{k}.xlsx", read_only=True).worksheets[0]
    wy = openpyxl.load_workbook(f"E-Field Data/Ey_Field_{k}.xlsx", read_only=True).worksheets[0]
    X = list(wx.iter_rows(values_only=True)); Y = list(wy.iter_rows(values_only=True))
    for _ in range(N):
        c = random.randrange(len(X[0]) // 2)            # rust column pair
        rr = random.randrange(2, 101)                   # data rows: 0° .. 360° (row 101 = 360°, same as 0°)
        rust = float(X[0][1 + 2 * c]); assert float(Y[0][1 + 2 * c]) == rust
        angle = (rr - 2) * 360 / 99
        b = dict(ex_re=X[rr][1 + 2 * c], ex_im=X[rr][2 + 2 * c], ey_re=Y[rr][1 + 2 * c], ey_im=Y[rr][2 + 2 * c], angle=angle)
        w = post(b); o = offline_predict(b["ex_re"], b["ex_im"], b["ey_re"], b["ey_im"], angle)
        a_key = round((angle % 360), 4); r_key = {0.1: 0.0, 99.9: 100.0}.get(round(rust, 1), round(rust, 1))
        i = cv_key.get((k, a_key, r_key))
        rows.append(dict(file=k, group=w["group"], rust_true=rust, angle=round(angle, 4), **{n: b[n] for n in ("ex_re", "ex_im", "ey_re", "ey_im")},
                         site_pred=round(w["rust"], 3), site_low=round(w["low"], 3), site_high=round(w["high"], 3), site_err=round(abs(w["rust"] - rust), 3),
                         site_in_range=w["low"] <= rust <= w["high"], site_flagged=w["distance"] >= 0.12,
                         offline_pred=round(o["rust_pct"], 3), site_vs_offline=abs(o["rust_pct"] - w["rust"]),
                         heldout_pred=None if i is None else round(float(cv["pred"][i]), 3),
                         heldout_err=None if i is None else round(abs(float(cv["pred"][i]) - rust), 3),
                         heldout_in_range=None if i is None else bool(cv["lo"][i] <= rust <= cv["hi"][i])))
    print("file", k, "done", flush=True)
with open("reports/website_verification.csv", "w", newline="") as fh:
    wr = csv.DictWriter(fh, fieldnames=rows[0].keys()); wr.writeheader(); wr.writerows(rows)
def summ(sel, key, rng):
    e = np.array([r[key] for r in sel if r[key] is not None]); c = np.array([r[rng] for r in sel if r[rng] is not None])
    return dict(n=len(e), mae=e.mean(), median=np.median(e), p90=np.percentile(e, 90), max=e.max(), within5=(e <= 5).mean(), within10=(e <= 10).mean(), in_range=c.mean())
S = {}
for name, sel in (("all", rows), ("A", [r for r in rows if r["group"] == "A"]), ("B", [r for r in rows if r["group"] == "B"])):
    S[name] = {"site_live": summ(sel, "site_err", "site_in_range"), "heldout": summ(sel, "heldout_err", "heldout_in_range")}
S["max_site_vs_offline_diff"] = max(r["site_vs_offline"] for r in rows)
S["flagged_as_unusual"] = sum(r["site_flagged"] for r in rows)
S["group_correct"] = sum((r["group"] == "B") == (r["file"] in (5, 7, 8, 9)) for r in rows)
S["worst_heldout"] = sorted([r for r in rows if r["heldout_err"] is not None], key=lambda r: -r["heldout_err"])[:8]
json.dump(S, open("reports/website_verification_summary.json", "w"), indent=1, default=float)
print(json.dumps({k: v for k, v in S.items() if k != "worst_heldout"}, indent=1, default=lambda x: round(float(x), 3)))
for r in S["worst_heldout"]: print(r["file"], r["rust_true"], r["angle"], "heldout", r["heldout_pred"], "site", r["site_pred"])
