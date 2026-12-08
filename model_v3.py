"""v3 rust model: invert the measured rust -> (Ex, Ey) map at each receiver angle.

For every receiver angle the dataset gives the field (Ex, Ey) of each file at every rust level.
A sample measured at angles θ1..θM gives the vector q = [Re Ex, Im Ex, Re Ey, Im Ey] at each angle.
We compare q against every recorded sample (file, rust level) at the same angles,

    d²(file, rust) = (1/M) Σ_m || q(θm) − E_file,rust(θm) ||²

and the estimate is the distance-weighted average rust of the k closest recorded samples.
Off-grid angles use linear interpolation of the recorded field between neighbouring receivers.
All readings of one sample are matched together, so the answer is one rust value for the sample,
whatever angles were used.
"""
import json, numpy as np

class RustModelV3:
    def __init__(self, npz="data/efield.npz", calib="models/v3_calibration.json", k=10):
        d = np.load(npz)
        n_ang = d["Ex"].shape[1] - 1                      # last row (360°) repeats 0°
        keep = np.ones(len(d["rust"]), bool); keep[[1, len(d["rust"]) - 2]] = False   # 0.1 / 99.9 duplicate 0 / 100
        self.rust = d["rust"][keep]; self.angles = d["angle"][:n_ang]
        Ex, Ey = d["Ex"][:, :n_ang][:, :, keep], d["Ey"][:, :n_ang][:, :, keep]
        self.V = np.stack([Ex.real, Ex.imag, Ey.real, Ey.imag], -1).astype(np.float64)   # files, angles, rust, 4
        self.groups = {"A": [1, 2, 3, 4, 6, 10], "B": [5, 7, 8, 9]}
        self.k = k
        try: self.calib = json.load(open(calib))
        except FileNotFoundError: self.calib = None
        self.scale = {g: float(np.sqrt((self.V[[f - 1 for f in fs]] ** 2).sum(-1).mean())) for g, fs in self.groups.items()}

    def templates(self, files, angle):
        """Recorded field of the given files at one angle (linear interpolation between receivers): files, rust, 4."""
        step = 360.0 / len(self.angles); t = (angle % 360.0) / step
        i0 = int(np.floor(t)) % len(self.angles); i1 = (i0 + 1) % len(self.angles); w = t - np.floor(t)
        idx = [f - 1 for f in files]
        return (1 - w) * self.V[idx, i0] + w * self.V[idx, i1]

    def _match(self, readings, files, exclude=None):
        q = np.array([[r[0].real, r[0].imag, r[1].real, r[1].imag] for r in readings])     # M, 4
        T = np.stack([self.templates(files, r[2]) for r in readings], 2)                     # files, rust, M, 4
        d2 = ((T - q[None, None]) ** 2).sum(-1).mean(-1)                                      # files, rust
        if exclude:
            band = exclude.get("rust_band", 0.0)
            if "rust" in exclude: d2[:, np.abs(self.rust - exclude["rust"]) <= band] = np.inf
            if "file" in exclude and exclude["file"] in files: d2[files.index(exclude["file"])] = np.inf
        return d2

    def _estimate(self, d2, m=2):
        flat = d2.ravel(); k = min(40 if m == 1 else self.k, np.isfinite(flat).sum())   # one reading is noisier: average more neighbours
        idx = np.argpartition(flat, k - 1)[:k]; w = 1.0 / np.sqrt(np.maximum(flat[idx], 1e-18))
        r = np.tile(self.rust, d2.shape[0])[idx]
        return float((w * r).sum() / w.sum()), float(np.sqrt(flat[idx].min()))

    def error_band(self, group, m):
        """Held-out error for this group and number of readings (from calibration)."""
        if not self.calib: return None
        rows = self.calib[group]; ms = sorted(int(x) for x in rows)
        use = max([x for x in ms if x <= m] or [ms[0]])
        return rows[str(use)]

    def predict(self, readings, exclude=None):
        """readings: list of (Ex complex, Ey complex, angle_deg). exclude: {'rust': r, 'rust_band': 1.0, 'file': f} for held-out checks."""
        best = None
        for g, files in self.groups.items():
            d2 = self._match(readings, files, exclude); dmin = float(np.sqrt(np.nanmin(d2)))
            if best is None or dmin < best[1]: best = (g, dmin, d2, files)
        g, _, d2, files = best
        est, dist = self._estimate(d2, len(readings))
        per = [self._estimate(self._match([r], files, exclude), 1)[0] for r in readings]   # each reading alone
        band = self.error_band(g, len(readings))
        lo, hi = (max(0.0, est - band["q80"]), min(100.0, est + band["q80"])) if band else (None, None)
        return {"rust": est, "low": lo, "high": hi, "group": g, "files": files, "n_readings": len(readings),
                "typical_error": band["mae"] if band else None, "distance": dist / self.scale[g], "per_reading": per}
