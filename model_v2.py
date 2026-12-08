"""v2 rust model: detect the setup group from the reading, normalise against that group's
healthy (0% rust) field at the same angle, then use a group-specific gradient-boosting model."""
import numpy as np
from features import make_features
GROUP_FILES = {0: [1, 2, 3, 4, 6, 10], 1: [5, 7, 8, 9]}

def interp_ref(ref_angles, ref_vals, angle_deg):
    """Periodic linear interpolation of a complex reference pattern over angle."""
    a = np.concatenate([ref_angles, [360.0]]); v = np.concatenate([ref_vals, ref_vals[:1]])
    t = np.mod(np.asarray(angle_deg, float), 360.0)
    return np.interp(t, a, v.real) + 1j * np.interp(t, a, v.imag)

def norm_features(ex, ey, angle, ex0, ey0):
    ex, ey = np.asarray(ex, complex), np.asarray(ey, complex)
    dx, dy, rx, ry = ex - ex0, ey - ey0, ex / ex0, ey / ey0
    return np.column_stack([make_features(ex, ey, angle), dx.real, dx.imag, dy.real, dy.imag, np.abs(dx), np.abs(dy),
                            rx.real, rx.imag, ry.real, ry.imag, np.abs(rx), np.abs(ry), np.angle(rx), np.angle(ry)])

class RustModelV2:
    def __init__(self, router, refs, ref_angles, models):
        self.router, self.refs, self.ref_angles, self.models = router, refs, ref_angles, models
    def predict(self, ex, ey, angle):
        ex, ey, angle = np.atleast_1d(ex).astype(complex), np.atleast_1d(ey).astype(complex), np.atleast_1d(angle).astype(float)
        g = self.router.predict(make_features(ex, ey, angle)).astype(int)
        out = {k: np.zeros(len(ex)) for k in ("rust_pct", "low_80", "high_80")}; out["group"] = g
        for grp in np.unique(g):
            m = g == grp; ex0 = interp_ref(self.ref_angles, self.refs[grp][0], angle[m]); ey0 = interp_ref(self.ref_angles, self.refs[grp][1], angle[m])
            Xn = norm_features(ex[m], ey[m], angle[m], ex0, ey0); M = self.models[grp]
            p, lo, hi = (np.clip(M[k].predict(Xn), 0, 100) for k in ("point", "q10", "q90"))
            out["rust_pct"][m] = p; out["low_80"][m] = np.minimum.reduce([lo, hi, p]); out["high_80"][m] = np.maximum.reduce([lo, hi, p])
        return out
