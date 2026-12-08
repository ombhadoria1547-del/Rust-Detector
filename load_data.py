"""Load the 20 E-field workbooks into one compressed numpy cache (data/efield.npz)."""
import numpy as np, openpyxl, os
SRC = "E-Field Data"
def load(path):
    ws = openpyxl.load_workbook(path, read_only=True).worksheets[0]
    rows = list(ws.iter_rows(values_only=True))
    rust = np.array([v for v in rows[0][1::2]], dtype=float)
    vals = np.array([r[1:] for r in rows[2:]], dtype=float)   # (n_angle, 2*n_rust)
    return rust, vals[:, 0::2] + 1j * vals[:, 1::2]           # (n_angle, n_rust)
if __name__ == "__main__":
    out = {}
    for comp in ("Ex", "Ey"):
        arrs = []
        for k in range(1, 11):
            rust, z = load(os.path.join(SRC, f"{comp}_Field_{k}.xlsx"))
            arrs.append(z); print(comp, k, z.shape, rust[:3], rust[-1])
        out[comp] = np.stack(arrs)          # (10 configs, n_angle, n_rust)
    out["rust"] = rust
    n = out["Ex"].shape[1]
    out["angle"] = np.linspace(0, 360, n)
    os.makedirs("data", exist_ok=True)
    np.savez_compressed("data/efield.npz", **out)
