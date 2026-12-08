"""Shared feature construction for the rust model."""
import numpy as np
def make_features(ex, ey, angle_deg):
    ex = np.asarray(ex, complex); ey = np.asarray(ey, complex); th = np.deg2rad(np.asarray(angle_deg, float))
    ax, ay = np.abs(ex), np.abs(ey)
    return np.column_stack([ex.real, ex.imag, ey.real, ey.imag, ax, ay,
                            np.log10(ax + 1e-9), np.log10(ay + 1e-9),
                            np.angle(ex), np.angle(ey), np.angle(ey * np.conj(ex)),
                            ax / (ay + 1e-9), np.cos(th), np.sin(th)])
FEATURE_NAMES = ["Ex_re","Ex_im","Ey_re","Ey_im","|Ex|","|Ey|","log|Ex|","log|Ey|",
                 "arg Ex","arg Ey","arg(Ey/Ex)","|Ex|/|Ey|","cos θ","sin θ"]
def load_table(path="data/efield.npz"):
    d = np.load(path); Ex, Ey, rust, ang = d["Ex"], d["Ey"], d["rust"], d["angle"]
    keep = np.ones(len(rust), bool); keep[[1, len(rust) - 2]] = False   # 0.1% and 99.9% duplicate 0% and 100%
    ang_keep = np.arange(len(ang) - 1)                                   # 360° row repeats 0°
    Ex, Ey, rust = Ex[:, ang_keep][:, :, keep], Ey[:, ang_keep][:, :, keep], rust[keep]
    ang = ang[ang_keep]
    F, A, R = np.meshgrid(np.arange(Ex.shape[0]), ang, rust, indexing="ij")
    return dict(ex=Ex.ravel(), ey=Ey.ravel(), angle=A.ravel(), rust=R.ravel(), file=F.ravel() + 1, Ex=Ex, Ey=Ey, rust_levels=rust, angles=ang)
