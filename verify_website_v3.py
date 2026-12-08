"""Verify the v3 website against the Excel files (website must run on localhost:5000).
Part 1: the same 200 single readings as the earlier check (reports/website_verification_v2.csv), re-read from the Excel files.
Part 2: 100 samples (10 per file) with 3, 5 and 99 receivers each, read straight from the Excel files.
Held-out answers use the site's holdout option: the sample's file and rust levels within ±1% are hidden."""
import csv, json, random, urllib.request, numpy as np, openpyxl
def post(body):
    req = urllib.request.Request("http://127.0.0.1:5000/api/predict", json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))
books = {}
def sheet(k):
    if k not in books:
        X = list(openpyxl.load_workbook(f"E-Field Data/Ex_Field_{k}.xlsx", read_only=True).worksheets[0].iter_rows(values_only=True))
        Y = list(openpyxl.load_workbook(f"E-Field Data/Ey_Field_{k}.xlsx", read_only=True).worksheets[0].iter_rows(values_only=True))
        books[k] = (X, Y)
    return books[k]
def reading(k, col, row):
    X, Y = sheet(k)
    return dict(ex_re=X[row][1 + 2 * col], ex_im=X[row][2 + 2 * col], ey_re=Y[row][1 + 2 * col], ey_im=Y[row][2 + 2 * col], angle=(row - 2) * 360 / 99)
def label(r): return {0.1: 0.0, 99.9: 100.0}.get(round(r, 1), r)   # duplicated columns carry the 0% / 100% field
old = list(csv.DictReader(open("reports/website_verification_v2.csv")))
part1 = []
for o in old:
    k = int(o["file"]); X, _ = sheet(k); rust = float(o["rust_true"])
    col = [i for i in range(len(X[0]) // 2) if abs(float(X[0][1 + 2 * i]) - rust) < 1e-9][0]
    row = int(round(float(o["angle"]) * 99 / 360)) + 2
    rd = reading(k, col, row)
    assert abs(rd["ex_re"] - float(o["ex_re"])) < 1e-12
    live = post({"readings": [rd]}); held = post({"readings": [rd], "holdout": {"file": k, "rust": label(rust)}})
    part1.append(dict(file=k, group=held["group"], rust_true=rust, angle=round(rd["angle"], 4), old_heldout=float(o["heldout_pred"]), new_heldout=round(held["rust"], 3),
                      old_err=abs(float(o["heldout_pred"]) - rust), new_err=abs(held["rust"] - rust), new_low=held["low"], new_high=held["high"], new_live=live["rust"]))
random.seed(99); part2 = []
for k in range(1, 11):
    X, _ = sheet(k)
    for _ in range(10):
        col = random.randrange(len(X[0]) // 2); rust = float(X[0][1 + 2 * col])
        for n in (3, 5, 99):
            rows = random.sample(range(2, 101), n)
            rds = [reading(k, col, r) for r in rows]
            held = post({"readings": rds, "holdout": {"file": k, "rust": label(rust)}})
            part2.append(dict(file=k, group=held["group"], rust_true=rust, n_receivers=n, heldout=round(held["rust"], 3), err=abs(held["rust"] - rust),
                              low=held["low"], high=held["high"], spread_single=float(np.std(held["per_reading"]))))
    print("file", k, flush=True)
for name, rows in (("website_verification_v3_single.csv", part1), ("website_verification_v3_multi.csv", part2)):
    with open("reports/" + name, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=rows[0].keys()); w.writeheader(); w.writerows(rows)
S = {"single": {}, "multi": {}}
for g in ("A", "B", "all"):
    sel = [r for r in part1 if g == "all" or r["group"] == g]
    oe, ne = np.array([r["old_err"] for r in sel]), np.array([r["new_err"] for r in sel])
    S["single"][g] = dict(n=len(sel), old_mae=oe.mean(), new_mae=ne.mean(), old_median=np.median(oe), new_median=np.median(ne),
                          new_in_range=np.mean([r["new_low"] <= r["rust_true"] <= r["new_high"] for r in sel]))
    for n in (3, 5, 99):
        sel2 = [r for r in part2 if r["n_receivers"] == n and (g == "all" or r["group"] == g)]
        e = np.array([r["err"] for r in sel2])
        S["multi"][f"{g}_{n}"] = dict(n=len(sel2), mae=e.mean(), median=np.median(e), p90=np.percentile(e, 90), max=e.max(), within5=(e <= 5).mean(),
                                      in_range=np.mean([r["low"] <= r["rust_true"] <= r["high"] for r in sel2]))
S["live_single_mae"] = float(np.mean([abs(r["new_live"] - r["rust_true"]) for r in part1]))
S["group_correct_single"] = sum((r["group"] == "B") == (r["file"] in (5, 7, 8, 9)) for r in part1)
json.dump(S, open("reports/website_verification_v3_summary.json", "w"), indent=1, default=float)
print(json.dumps(S, indent=1, default=lambda x: round(float(x), 2)))
