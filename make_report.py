"""Build Rust_Detector_Report.pdf: figures from the data and saved results, then the report.
Run:  python make_report.py      (needs reportlab and matplotlib; website screenshots in reports/report_figs/shot_*.png are optional)
"""
import csv, json, os, datetime
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from model_v3 import RustModelV3

ROOT = os.path.dirname(os.path.abspath(__file__)); os.chdir(ROOT)
FIG = "reports/report_figs"; os.makedirs(FIG, exist_ok=True)
OXIDE, OXHI, FX, FY, INK, MUTED, GRID = "#B4532A", "#D9773F", "#2B6492", "#2F7F6E", "#17222D", "#586572", "#D5DBE0"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 9, "axes.edgecolor": MUTED, "axes.labelcolor": INK, "xtick.color": MUTED, "ytick.color": MUTED,
                     "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6, "legend.frameon": False,
                     "figure.dpi": 200, "savefig.bbox": "tight", "mathtext.fontset": "dejavusans"})

M = RustModelV3(); V, RUST, ANG = M.V, M.rust, M.angles
A_FILES, B_FILES = M.groups["A"], M.groups["B"]
calib = json.load(open("models/v3_calibration.json"))
metrics = json.load(open("reports/metrics.json"))
vsum = json.load(open("reports/website_verification_v3_summary.json"))
single = list(csv.DictReader(open("reports/website_verification_v3_single.csv")))
multi = list(csv.DictReader(open("reports/website_verification_v3_multi.csv")))
nrm = lambda x: float(np.sqrt((x ** 2).sum()))
j50 = int(np.argmin(abs(RUST - 50)))
DEMO = [(complex(-0.005499526607444537, -0.04961483127335536), complex(-0.932106803430402, 0.387349463068476), 0.0),
        (complex(0.04366028328035787, -0.08559390953824017), complex(0.351740927426592, 0.09076178968299764), 72.7273),
        (complex(0.332444032114796, -0.238085621951515), complex(0.01605950051736841, -0.162176096151243), 145.4545),
        (complex(-0.09956300216400683, 0.336363171186563), complex(-0.175514012504921, -0.08993031135319268), 218.1818),
        (complex(-0.06646213151269939, 0.168778100127988), complex(0.275161371223086, 0.08876238165024992), 290.9091)]

def save(fig, name): p = f"{FIG}/{name}.png"; fig.savefig(p); plt.close(fig); return p

# ---------- figures ----------
def fig_setup():
    fig, ax = plt.subplots(figsize=(4.2, 4.2)); ax.set_aspect("equal"); ax.axis("off")
    th = np.deg2rad(np.linspace(0, 360, 100))
    ax.plot(160 * np.cos(th), 160 * np.sin(th), color=GRID, lw=0.8, zorder=1)
    ax.scatter(160 * np.cos(th[:-1]), 160 * np.sin(th[:-1]), s=7, color=FX, zorder=2)
    for d in (0, 90, 180, 270):
        a = np.deg2rad(d); ax.text(185 * np.cos(a), 185 * np.sin(a) + (14 if d == 180 else 0), f"{d}°", ha="center", va="center", color=MUTED, fontsize=8)
    ax.add_patch(plt.Rectangle((-38, -15), 76, 30, color="#7E8A95", zorder=3)); ax.add_patch(plt.Rectangle((-38, -15), 76, 30, color=OXIDE, alpha=0.45, zorder=4))
    ax.text(0, 0, "iron\nsample", ha="center", va="center", color="white", fontsize=7, zorder=5)
    ax.add_patch(plt.Rectangle((-212, -9), 10, 18, color=OXHI)); ax.text(-207, -26, "Tx", ha="center", color=MUTED, fontsize=8)
    for r in (30, 55, 80, 105, 130):
        ax.add_patch(matplotlib.patches.Arc((-207, 0), 2 * r, 2 * r, theta1=-22, theta2=22, color=INK, lw=0.8, alpha=0.5))
    for r in (55, 85, 115, 145):
        ax.add_patch(plt.Circle((0, 0), r, fill=False, ls=(0, (2, 3)), color=OXHI, lw=0.8, alpha=0.6))
    a = np.deg2rad(40); ax.annotate("", xy=(160 * np.cos(a), 160 * np.sin(a)), xytext=(0, 0), arrowprops=dict(arrowstyle="-", ls="--", color=MUTED, lw=0.8))
    ax.text(95 * np.cos(a) + 8, 95 * np.sin(a) + 6, "θ", color=INK, fontsize=10)
    ax.text(0, -212, "100 receivers (one every 3.64°) record E$_x$ and E$_y$", ha="center", fontsize=8, color=INK)
    ax.set_xlim(-225, 205); ax.set_ylim(-222, 205); return save(fig, "setup")

def fig_groups():
    fig, axs = plt.subplots(1, 2, figsize=(7.2, 3.1))
    for ax, j, lab in ((axs[0], 0, "clean iron (0% rust)"), (axs[1], j50, "50% rust")):
        D = np.array([[nrm(V[f, :, j] - V[g, :, j]) / nrm(V[g, :, j]) * 100 for g in range(10)] for f in range(10)])
        order = [f - 1 for f in A_FILES + B_FILES]; D = D[np.ix_(order, order)]
        im = ax.imshow(np.minimum(D, 60), cmap="Oranges", vmin=0, vmax=60)
        ax.set_xticks(range(10)); ax.set_yticks(range(10)); labs = [str(f) for f in A_FILES + B_FILES]
        ax.set_xticklabels(labs); ax.set_yticklabels(labs); ax.grid(False); ax.set_title(lab.capitalize(), fontsize=9)
        ax.axhline(5.5, color=INK, lw=0.8); ax.axvline(5.5, color=INK, lw=0.8); ax.set_xlabel("file"); ax.set_ylabel("file")
    cb = fig.colorbar(im, ax=axs, shrink=0.8); cb.set_label("relative difference (%), capped at 60")
    return save(fig, "groups")

def fig_sensitivity():
    fig, ax = plt.subplots(figsize=(7.2, 2.9))
    for f in range(1, 11):
        c = [nrm(V[f - 1, :, j] - V[f - 1, :, 0]) / nrm(V[f - 1, :, 0]) * 100 for j in range(0, len(RUST), 5)]
        ax.plot(RUST[::5], c, color=FX if f in A_FILES else OXHI, lw=1, alpha=0.8, label=("group A files" if f == 1 else "group B files" if f == 5 else None))
    ax.set_xlabel("rust %"); ax.set_ylabel("change from clean field (%)"); ax.legend(); ax.set_title("How far the field moves away from the clean-iron field as rust grows (all 99 receivers)", fontsize=9)
    return save(fig, "sensitivity")

def fig_polar():
    fig, axs = plt.subplots(1, 2, figsize=(7.2, 3.3), subplot_kw={"projection": "polar"})
    th = np.deg2rad(np.append(ANG, 360))
    for ax, sl, name in ((axs[0], slice(0, 2), "|E$_x$|"), (axs[1], slice(2, 4), "|E$_y$|")):
        for j, c, lab in ((0, MUTED, "0%"), (j50, FX, "50%"), (len(RUST) - 1, OXIDE, "100%")):
            m = np.sqrt((V[0, :, j, sl] ** 2).sum(-1)); ax.plot(th, np.append(m, m[0]), color=c, lw=1.3, label=f"{lab} rust")
        ax.set_title(f"{name} around the ring, file 1", fontsize=9, pad=12); ax.tick_params(labelsize=7)
    axs[1].legend(loc="lower right", bbox_to_anchor=(1.25, -0.12), fontsize=7)
    return save(fig, "polar")

def fig_ambiguity():
    fig, axs = plt.subplots(1, 2, figsize=(7.2, 2.8), sharey=False)
    for ax, a in ((axs[0], 0.0), (axs[1], 90.9091)):
        T = M.templates(A_FILES, a)
        for i, f in enumerate(A_FILES):
            ax.plot(RUST, np.hypot(T[i, :, 0], T[i, :, 1]), color=FX, lw=0.6, alpha=0.6, label="|E$_x$|, group A files" if i == 0 else None)
            ax.plot(RUST, np.hypot(T[i, :, 2], T[i, :, 3]), color=FY, lw=0.6, alpha=0.6, label="|E$_y$|, group A files" if i == 0 else None)
        ax.set_title(f"Receiver at {a:.1f}°", fontsize=9); ax.set_xlabel("rust %"); ax.set_ylabel("field strength")
    axs[0].legend(fontsize=7)
    return save(fig, "ambiguity")

def fig_valley():
    fig, ax = plt.subplots(figsize=(7.2, 2.9))
    files = A_FILES
    for m, c in ((1, "#9DB7CC"), (3, FX), (5, INK)):
        d = np.sqrt(M._match(DEMO[:m], files)).min(0) / M.scale["A"]
        w = 30; tr = np.convolve(d, np.ones(w) / w, mode="same")
        ax.plot(RUST, d, color=c, lw=0.4, alpha=0.35); ax.plot(RUST[w:-w], tr[w:-w], color=c, lw=2, label=f"{m} receiver{'s' if m > 1 else ''}")
    ax.axvline(47.3, color=OXIDE, ls="--", lw=1.2, label="true rust 47.3%")
    ax.set_xlabel("rust level of the recorded sample (%)"); ax.set_ylabel("mismatch d (relative)"); ax.legend(ncol=4, fontsize=7.5)
    ax.set_title("Mismatch between the file 1 test sample and the closest recorded sample at every rust level", fontsize=9)
    return save(fig, "valley")

def fig_receivers():
    fig, ax = plt.subplots(figsize=(7.2, 2.9))
    for g, c in (("A", FX), ("B", OXHI)):
        ms = sorted(int(m) for m in calib[g]); mae = [calib[g][str(m)]["mae"] for m in ms]; q80 = [calib[g][str(m)]["q80"] for m in ms]
        ax.plot(ms, mae, "o-", color=c, lw=1.8, ms=3.5, label=f"group {g}: average error"); ax.plot(ms, q80, "--", color=c, lw=1, label=f"group {g}: 80% of errors below")
    ax.set_xscale("log"); ax.set_xticks([1, 2, 3, 5, 8, 12, 25, 50, 99]); ax.set_xticklabels([1, 2, 3, 5, 8, 12, 25, 50, 99])
    ax.set_xlabel("receivers used per sample"); ax.set_ylabel("error (rust % points)"); ax.legend(ncol=2, fontsize=7.5, loc="upper right"); ax.set_ylim(0, 31)
    ax.set_title("Held-out error against number of receivers (400 test samples per point)", fontsize=9)
    return save(fig, "receivers")

def fig_scatter():
    fig, axs = plt.subplots(1, 2, figsize=(7.2, 3.3))
    for ax, rows, title, get in ((axs[0], single, "1 receiver (200 readings)", lambda r: float(r["new_heldout"])),
                                 (axs[1], [r for r in multi if r["n_receivers"] == "5"], "5 receivers (100 samples)", lambda r: float(r["heldout"]))):
        for g, c in (("A", FX), ("B", OXHI)):
            rr = [r for r in rows if r["group"] == g]; ax.scatter([float(r["rust_true"]) for r in rr], [get(r) for r in rr], s=9, color=c, alpha=0.75, label=f"group {g}")
        ax.plot([0, 100], [0, 100], color=MUTED, ls="--", lw=0.8); ax.set_xlim(0, 100); ax.set_ylim(0, 100); ax.set_aspect("equal")
        ax.set_xlabel("true rust %"); ax.set_ylabel("held-out estimate %"); ax.set_title(title, fontsize=9); ax.legend(fontsize=7)
    return save(fig, "scatter")

def fig_bins():
    fig, ax = plt.subplots(figsize=(7.2, 2.7)); x = np.arange(10); w = 0.38
    for k, (g, c) in enumerate((("A", FX), ("B", OXHI))):
        rr = [r for r in single if r["group"] == g]; vals = []
        for b in range(10):
            e = [float(r["new_err"]) for r in rr if min(int(float(r["rust_true"]) // 10), 9) == b]; vals.append(np.mean(e) if e else 0)
        ax.bar(x + (k - 0.5) * w, vals, w, color=c, label=f"group {g}")
    ax.set_xticks(x); ax.set_xticklabels([f"{b*10}–{b*10+10}" for b in range(10)], fontsize=7.5); ax.set_xlabel("true rust (%)"); ax.set_ylabel("average error (points)")
    ax.legend(); ax.set_title("Single-reading held-out error by rust level (website verification, 200 readings)", fontsize=9)
    return save(fig, "bins")

def fig_versions():
    fig, ax = plt.subplots(figsize=(7.2, 2.6))
    labs = ["v1\n1 reading", "v2\n1 reading", "v3\n1 reading", "v3\n5 receivers", "v3\n99 receivers"]
    A = [metrics["single_angle"]["rust_block_cv"]["MAE_groupA"], metrics["single_angle_v2_group_routed_ref_norm"]["rust_block_cv"]["MAE_groupA"], calib["A"]["1"]["mae"], calib["A"]["5"]["mae"], calib["A"]["99"]["mae"]]
    B = [metrics["single_angle"]["rust_block_cv"]["MAE_groupB"], metrics["single_angle_v2_group_routed_ref_norm"]["rust_block_cv"]["MAE_groupB"], calib["B"]["1"]["mae"], calib["B"]["5"]["mae"], calib["B"]["99"]["mae"]]
    x = np.arange(5); w = 0.38
    ax.bar(x - w / 2, A, w, color=FX, label="group A"); ax.bar(x + w / 2, B, w, color=OXHI, label="group B")
    for i in range(5): ax.text(x[i] - w / 2, A[i] + 0.3, f"{A[i]:.1f}", ha="center", fontsize=7); ax.text(x[i] + w / 2, B[i] + 0.3, f"{B[i]:.1f}", ha="center", fontsize=7)
    ax.set_xticks(x); ax.set_xticklabels(labs, fontsize=7.5); ax.set_ylabel("average error (points)"); ax.legend(); ax.set_ylim(0, 17); ax.set_title("Average error of each model version (v1: boosted trees, v2: grouped and normalised, v3: matching)", fontsize=9)
    return save(fig, "versions")

def eq(name, tex, size=13):
    fig = plt.figure(figsize=(0.01, 0.01)); fig.text(0, 0, f"${tex}$", fontsize=size, color=INK)
    p = f"{FIG}/eq_{name}.png"; fig.savefig(p, dpi=300, bbox_inches="tight", pad_inches=0.03, transparent=True); plt.close(fig); return p

print("figures...")
F = {k: f() for k, f in {"setup": fig_setup, "groups": fig_groups, "sens": fig_sensitivity, "polar": fig_polar, "amb": fig_ambiguity, "valley": fig_valley,
                         "recv": fig_receivers, "scatter": fig_scatter, "bins": fig_bins, "versions": fig_versions}.items()}
E = {
    "phasor": eq("phasor", r"E_x = |E_x|\,e^{j\varphi_x} = \Re E_x + j\,\Im E_x"),
    "q": eq("q", r"\mathbf{q}(\theta) = \left(\Re E_x,\ \Im E_x,\ \Re E_y,\ \Im E_y\right) \in \mathbb{R}^4"),
    "interp": eq("interp", r"\mathbf{E}_{f,r}(\theta) = (1-w)\,\mathbf{E}_{f,r}(\theta_i) + w\,\mathbf{E}_{f,r}(\theta_{i+1}),\quad w = \frac{\theta-\theta_i}{3.636^\circ}"),
    "d2": eq("d2", r"d^2(f,r) = \frac{1}{M}\sum_{m=1}^{M}\left\Vert \mathbf{q}(\theta_m) - \mathbf{E}_{f,r}(\theta_m)\right\Vert^2"),
    "group": eq("group", r"g^* = \arg\min_{g\in\{A,B\}}\ \min_{f\in g,\ r}\ d(f,r)"),
    "knn": eq("knn", r"\hat r = \frac{\sum_{j=1}^{k} r_j\,/\,d_j}{\sum_{j=1}^{k} 1/d_j},\qquad k = 40\ \mathrm{for}\ M = 1,\quad k = 10\ \mathrm{for}\ M \geq 2"),
    "range": eq("range", r"[\,\hat r - q_{80}(g^*,M),\ \ \hat r + q_{80}(g^*,M)\,]\ \cap\ [0,100]"),
    "scale": eq("scale", r"s_g = \sqrt{\mathrm{mean}_{f\in g,\theta,r}\ \Vert \mathbf{E}_{f,r}(\theta)\Vert^2},\qquad \tilde d = d / s_g"),
    "sens": eq("sens", r"S_f(r) = \frac{\Vert \mathbf{E}_{f,r} - \mathbf{E}_{f,0}\Vert}{\Vert \mathbf{E}_{f,0}\Vert}\ \ \mathrm{(over\ all\ 99\ receivers)}"),
}

# ---------- numbers used in the text ----------
sensA = nrm(V[0, :, -1] - V[0, :, 0]) / nrm(V[0, :, 0]) * 100; sensB = nrm(V[4, :, -1] - V[4, :, 0]) / nrm(V[4, :, 0]) * 100
d50 = lambda fs: np.mean([nrm(V[f - 1, :, j50] - V[g - 1, :, j50]) / nrm(V[g - 1, :, j50]) * 100 for f in fs for g in fs if f != g])
d0AB = nrm(V[4, :, 0] - V[0, :, 0]) / nrm(V[0, :, 0]) * 100
vs = vsum["single"]; vm = vsum["multi"]

# ---------- PDF ----------
print("pdf...")
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Image, Table, TableStyle, PageBreak, KeepTogether, CondPageBreak)
from reportlab.platypus.tableofcontents import TableOfContents

fdir = os.path.join(os.path.dirname(matplotlib.__file__), "mpl-data", "fonts", "ttf")
for n, f in (("Sans", "DejaVuSans.ttf"), ("Sans-B", "DejaVuSans-Bold.ttf"), ("Sans-I", "DejaVuSans-Oblique.ttf"), ("Serif", "DejaVuSerif.ttf"), ("Mono", "DejaVuSansMono.ttf")):
    pdfmetrics.registerFont(TTFont(n, os.path.join(fdir, f)))
pdfmetrics.registerFontFamily("Sans", normal="Sans", bold="Sans-B", italic="Sans-I", boldItalic="Sans-B")

C_INK, C_MUT, C_OX, C_RULE, C_TINT = colors.HexColor(INK), colors.HexColor(MUTED), colors.HexColor(OXIDE), colors.HexColor("#C5CDD4"), colors.HexColor("#F2F4F6")
S = {
    "body": ParagraphStyle("body", fontName="Sans", fontSize=9.4, leading=14, textColor=C_INK, spaceAfter=6),
    "small": ParagraphStyle("small", fontName="Sans", fontSize=8, leading=11, textColor=C_MUT, spaceAfter=4),
    "cap": ParagraphStyle("cap", fontName="Sans", fontSize=8, leading=11, textColor=C_MUT, spaceBefore=2, spaceAfter=10),
    "h1": ParagraphStyle("h1", fontName="Sans-B", fontSize=16, leading=20, textColor=C_INK, spaceBefore=4, spaceAfter=10),
    "h2": ParagraphStyle("h2", fontName="Sans-B", fontSize=11.5, leading=15, textColor=C_INK, spaceBefore=10, spaceAfter=5),
    "bul": ParagraphStyle("bul", fontName="Sans", fontSize=9.4, leading=13.5, textColor=C_INK, leftIndent=12, bulletIndent=2, spaceAfter=3),
    "code": ParagraphStyle("code", fontName="Mono", fontSize=8.2, leading=11.5, textColor=C_INK, backColor=C_TINT, borderPadding=5, leftIndent=4, spaceBefore=3, spaceAfter=9),
    "note": ParagraphStyle("note", fontName="Sans", fontSize=8.8, leading=13, textColor=C_INK, backColor=colors.HexColor("#FBEFE9"), borderPadding=6, leftIndent=4, rightIndent=4, spaceBefore=4, spaceAfter=10),
    "cell": ParagraphStyle("cell", fontName="Sans", fontSize=8, leading=10.5, textColor=C_INK),
    "cellb": ParagraphStyle("cellb", fontName="Sans-B", fontSize=8, leading=10.5, textColor=C_INK),
    "toc1": ParagraphStyle("toc1", fontName="Sans", fontSize=10, leading=16, textColor=C_INK),
}
W = A4[0] - 40 * mm

class Doc(BaseDocTemplate):
    def afterFlowable(self, f):
        if isinstance(f, Paragraph) and f.style.name == "h1":
            self.notify("TOCEntry", (0, f.getPlainText(), self.page))
            key = "h" + str(abs(hash(f.getPlainText()))); self.canv.bookmarkPage(key); self.canv.addOutlineEntry(f.getPlainText(), key, 0, closed=False)

def page(c, d):
    c.saveState(); c.setFont("Sans", 7.5); c.setFillColor(C_MUT)
    if d.page > 1:
        c.drawString(20 * mm, 12 * mm, "Rust detector: project report"); c.drawRightString(A4[0] - 20 * mm, 12 * mm, f"Page {d.page}")
        c.setStrokeColor(C_RULE); c.setLineWidth(0.5); c.line(20 * mm, 15 * mm, A4[0] - 20 * mm, 15 * mm)
    c.restoreState()

doc = Doc("Rust_Detector_Report.pdf", pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=22 * mm,
          title="Rust detector: project report", author="Rust detector project", subject="Estimating iron rust from scattered electric fields")
doc.addPageTemplates([PageTemplate("p", [Frame(20 * mm, 22 * mm, W, A4[1] - 40 * mm, id="f")], onPage=page)])

st = []
P = lambda t, s="body": st.append(Paragraph(t, S[s]))
H1 = lambda t: (st.append(CondPageBreak(60 * mm)), st.append(Paragraph(t, S["h1"])))
H2 = lambda t: st.append(Paragraph(t, S["h2"]))
def B(items):
    for t in items: st.append(Paragraph(t, S["bul"], bulletText="•"))
    st.append(Spacer(1, 4))
def IMG(path, width=W, cap=None):
    from reportlab.lib.utils import ImageReader
    iw, ih = ImageReader(path).getSize(); h = width * ih / iw
    items = [Image(path, width=width, height=h)]
    if cap: items.append(Paragraph(cap, S["cap"]))
    st.append(KeepTogether(items))
def EQ(path, scale=0.32):
    from reportlab.lib.utils import ImageReader
    iw, ih = ImageReader(path).getSize(); w = min(iw * scale * 72 / 300 * 3.1, W * 0.95)
    t = Table([[Image(path, width=w, height=w * ih / iw)]], colWidths=[W]); t.setStyle(TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER"), ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]))
    st.append(t)
def TBL(rows, widths, head=True, zebra=True):
    data = [[Paragraph(str(c), S["cellb" if (head and i == 0) else "cell"]) for c in r] for i, r in enumerate(rows)]
    t = Table(data, colWidths=[w * W for w in widths], repeatRows=1 if head else 0)
    sty = [("VALIGN", (0, 0), (-1, -1), "TOP"), ("LINEBELOW", (0, 0), (-1, 0), 0.8, C_INK), ("LINEBELOW", (0, 1), (-1, -1), 0.3, C_RULE),
           ("TOPPADDING", (0, 0), (-1, -1), 3.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5), ("LEFTPADDING", (0, 0), (-1, -1), 4)]
    if zebra: sty += [("BACKGROUND", (0, i), (-1, i), C_TINT) for i in range(2, len(rows), 2)]
    t.setStyle(TableStyle(sty)); st.append(t); st.append(Spacer(1, 8))
f1 = lambda x: f"{x:.1f}"

# cover
st.append(Spacer(1, 40 * mm))
st.append(Paragraph("Rust detector", ParagraphStyle("t", fontName="Sans-B", fontSize=34, leading=40, textColor=C_INK)))
st.append(Spacer(1, 6))
st.append(Paragraph("Estimating how much of an iron sample has rusted from the electric field it scatters", ParagraphStyle("st", fontName="Sans", fontSize=14, leading=19, textColor=C_MUT)))
st.append(Spacer(1, 14))
st.append(Paragraph("Project report: data analysis, physics background, the model and its mathematics, validation, the website, and limits", S["body"]))
st.append(Spacer(1, 30 * mm))
IMG(F["setup"], width=85 * mm)
st.append(Spacer(1, 14 * mm))
P(f"Report date: {datetime.date.today():%d %B %Y}. Every number in this report was computed from the 20 Excel files in <i>E-Field Data</i> or from the saved results in <i>reports/</i> and <i>models/</i>; <i>make_report.py</i> rebuilds it.", "small")
st.append(PageBreak())

st.append(Paragraph("Contents", ParagraphStyle("ct", parent=S["h1"])))
toc = TableOfContents(); toc.levelStyles = [S["toc1"]]; st.append(toc); st.append(PageBreak())

# 1 summary
H1("1. Summary")
P("The goal was a model that estimates the rust percentage of an iron sample from the electric field measured around it, and an interactive local website that uses it. "
  "The data are 20 Excel files: E<sub>x</sub> and E<sub>y</sub> (complex) recorded by 100 receivers in a circle around the sample, for 10 setups, at every rust level from 0% to 100% in 0.1% steps.")
B([f"<b>The data splits into two groups of setups.</b> Group A (files 1, 2, 3, 4, 6, 10) is strongly rust-sensitive: the field moves {sensA:.0f}% away from the clean-iron field at 100% rust. Group B (files 5, 7, 8, 9) moves only {sensB:.1f}%.",
   "<b>One reading at one angle is not enough to pin rust down</b>: at a single receiver, several rust levels give nearly the same field. Readings from several receivers of the same sample, matched together, remove most of that ambiguity.",
   "<b>The final model (v3)</b> compares all readings of a sample with every recorded sample (file and rust level) at the same receiver angles and averages the rust of the closest matches. It reports an estimate, an 80% likely range and warnings for readings that do not fit.",
   f"<b>Held-out accuracy</b> (the sample's own file and every rust level within 1% of the truth hidden): group A averages {calib['A']['1']['mae']:.1f} points with 1 receiver, {calib['A']['5']['mae']:.1f} with 5 and {calib['A']['99']['mae']:.1f} with 99; group B {calib['B']['1']['mae']:.1f}, {calib['B']['5']['mae']:.1f} and {calib['B']['99']['mae']:.1f}.",
   "<b>The website</b> (Flask, http://127.0.0.1:5000) has seven tabs: Detector, How it works, What's happening, Data explorer, Accuracy, History, and Help &amp; about. It starts with a double-click on <i>Open Rust Detector.bat</i>."])
TBL([["Setup group", "1 receiver", "3 receivers", "5 receivers", "99 receivers"],
     ["A (files 1, 2, 3, 4, 6, 10)", f1(calib["A"]["1"]["mae"]), f1(calib["A"]["3"]["mae"]), f1(calib["A"]["5"]["mae"]), f1(calib["A"]["99"]["mae"])],
     ["B (files 5, 7, 8, 9)", f1(calib["B"]["1"]["mae"]), f1(calib["B"]["3"]["mae"]), f1(calib["B"]["5"]["mae"]), f1(calib["B"]["99"]["mae"])]],
    [0.32, 0.17, 0.17, 0.17, 0.17])
P("Table 1. Average held-out error of the final model, in rust percentage points (calibration run, 400 test samples per cell).", "cap")

# 2 setup
H1("2. Objective and measurement setup")
P("A transmitter illuminates an iron sample with an electromagnetic wave. The sample scatters the wave in all directions, and 100 receivers placed evenly in a circle around it record the scattered electric field in two directions, E<sub>x</sub> and E<sub>y</sub>. "
  "Each value is complex (a real and an imaginary part), so one receiver gives four numbers. As the iron rusts, the scattered field changes, and the task is to go backwards: from the measured field to the rust percentage.")
P("The receivers are at angles θ = 0°, 3.636°, 7.273°, … 360° (100 equally spaced values from 0° to 360° inclusive). The receiver at 360° faces the same direction as 0° and records the same field (difference below 10<super>-13</super>), so there are 99 distinct directions.")
P("Requirements set by the project: the inputs are E<sub>x</sub> (real, imaginary), E<sub>y</sub> (real, imaginary) and the angle; the output is the predicted rust percentage from a model that follows a clear mathematical method; the dataset is used to verify the answers; and the result is an interactive website on localhost that also shows the error and graphs.")

# 3 data
H1("3. The dataset")
H2("3.1 Structure")
TBL([["Item", "Value"],
     ["Files", "Ex_Field_1..10.xlsx and Ey_Field_1..10.xlsx in <i>E-Field Data</i>: 10 setups, each with an E<sub>x</sub> file and an E<sub>y</sub> file"],
     ["Rows", "100 receiver angles, 0° to 360° in steps of 3.636°"],
     ["Columns", "1001 rust levels, 0% to 100% in 0.1% steps, each a pair of real and imaginary columns"],
     ["Size", "10 setups × 100 angles × 1001 rust levels × 2 fields = 2,002,000 complex values"],
     ["Loaded into", "<i>data/efield.npz</i> by <i>load_data.py</i> (arrays Ex, Ey of shape 10 × 100 × 1001)"]], [0.18, 0.82])
H2("3.2 Cleaning")
B(["<b>Duplicate rust columns.</b> In every file the 0.1% column is identical to 0%, and 99.9% is identical to 100% (maximum difference exactly 0). They look like export duplicates, so both were dropped, leaving 999 rust levels.",
   "<b>Duplicate angle.</b> The 360° row repeats 0° and was dropped, leaving 99 receiver directions.",
   "After cleaning: 10 files × 99 angles × 999 rust levels = 989,010 readings, each with four numbers."])
H2("3.3 Two groups of setups")
P(f"Comparing files directly shows two clear groups. Within group A, all six files are identical for clean iron (0% rust) and identical again at 100% rust, but differ by about {d50(A_FILES):.0f}% at 50%: they start and end in the same state but rust along different paths, like different random patterns of rust. "
  f"Group B behaves the same way among its own four files, with about {d50(B_FILES):.1f}% difference at 50%. Between the groups, even the clean-iron fields differ by {d0AB:.0f}%: group B has a different field pattern around the ring, not just a scaled copy.")
IMG(F["groups"], cap="Figure 1. Relative difference between the 99-receiver field patterns of every pair of files, for clean iron and at 50% rust. Files are ordered A then B; the lines mark the group boundary.")
EQ(E["sens"])
IMG(F["sens"], cap=f"Figure 2. Sensitivity S<sub>f</sub>(r): how far each file's field moves from its clean-iron field. Group A reaches {sensA:.1f}% at 100% rust; group B only {sensB:.1f}%.")
P(f"This is the most important property of the data. In group B the whole effect of rust is about {sensB:.1f}% of the field, and the difference between two group B files at the same rust level is about {d50(B_FILES):.1f}%, the same size as the rust signal. So group B can only be estimated roughly, whatever the model. In group A the rust signal ({sensA:.0f}%) is several times larger than the file-to-file spread (~{d50(A_FILES):.0f}%).", "note")
H2("3.4 Field patterns around the ring")
IMG(F["polar"], cap="Figure 3. Field strength around the ring for file 1 at 0%, 50% and 100% rust. Rust changes the pattern differently in different directions.")
P("We also searched for a public dataset of the same kind to compare against and found none, so all conclusions come from these files. The project brief said the files are for the same material; the data suggests two different measurement configurations.")

# 4 physics
H1("4. Physics background")
P("This section explains why the field depends on rust. It is general electromagnetic theory, not something the files prove: the files contain no frequency, geometry or material data. What the data does show is summarised at the end.", "note")
H2("4.1 The incident wave and the iron")
P("The transmitter sends a time-harmonic electromagnetic wave. When it reaches the iron, its electric field drives the free electrons of the metal. Iron is a good conductor, so these electrons form surface currents that almost cancel the field inside the metal. "
  "The surface currents radiate a new wave in all directions: the scattered field. What the receivers measure is this scattered field (with the incident field, depending on the setup) in each direction θ.")
H2("4.2 What rust changes")
P("Rust is iron oxide: a poor conductor and a lossy dielectric. As a rust layer grows, three things happen: the conducting surface shrinks or roughens, part of the wave energy is absorbed in the oxide, and the wave travels through a layer with different permittivity, which delays it. "
  "Together these change both the strength and the timing (phase) of the surface currents, and therefore the scattered field. Because the currents are spread over the body, the change is different in every direction, which is why the pattern around the ring changes shape (Figure 3) rather than just shrinking.")
H2("4.3 Why the values are complex")
P("For a single-frequency wave each field component is described by an amplitude and a phase, written as a complex number (a phasor):")
EQ(E["phasor"])
P("The real and imaginary parts in the Excel files are this phasor. |E| is the strength and φ the phase relative to the transmitter. Both carry information about the rust, so the model uses all four numbers (real and imaginary of E<sub>x</sub> and E<sub>y</sub>), not just the strengths.")
H2("4.4 What the data itself shows")
B([f"Rust changes the field smoothly from 0% to 100%; for group A the total change is {sensA:.0f}%, for group B {sensB:.1f}%.",
   "The change differs by direction, both in strength and in phase.",
   "At a fixed receiver, the field is not a one-to-one function of rust (Figure 4): curves rise and fall, and different files cross each other. One reading therefore cannot identify the rust level precisely; several directions together can.",
   "Each rust column in the files holds all receivers under one label, so a rust level is one value for the whole sample, seen from every direction. The model gives one rust value per sample; the data cannot show rust that differs by direction."])
IMG(F["amb"], cap="Figure 4. Field strength at two receivers against rust for the six group A files. Several rust levels give similar values, and the files cross, so a single reading is ambiguous.")

# 5 model history
H1("5. How the model was developed")
P("Three versions were built. Each was tested honestly on data it had not seen, and each change was made to fix a problem found in testing.")
H2("5.1 Version 1: boosted trees on physics features")
P("Each reading was turned into 14 features: the real and imaginary parts of E<sub>x</sub> and E<sub>y</sub>, their magnitudes and log-magnitudes, their phases, the phase difference arg(E<sub>y</sub>/E<sub>x</sub>), the magnitude ratio, and cos θ, sin θ. "
  "A histogram gradient-boosting regressor (scikit-learn) learned rust from these, with quantile models (10% and 90%) for a range.")
P(f"Validation: rust levels were cut into 2%-wide blocks, dealt into 5 folds, and each fold was predicted by a model trained on the others, so the model never saw rust within the same block. Result: average error {metrics['single_angle']['rust_block_cv']['MAE']:.1f} points (group A {metrics['single_angle']['rust_block_cv']['MAE_groupA']:.1f}, group B {metrics['single_angle']['rust_block_cv']['MAE_groupB']:.1f}), against {metrics['single_angle']['baseline_predict_mean']['MAE']:.1f} for always guessing the average. "
  f"Leaving one whole file out gave {np.mean([v for k, v in metrics['single_angle']['leave_one_file_out_MAE'].items() if int(k) in A_FILES]):.1f} for group A files and {np.mean([v for k, v in metrics['single_angle']['leave_one_file_out_MAE'].items() if int(k) in B_FILES]):.1f} for group B files. "
  f"A second model that used all 99 receivers of a sample at once reached {metrics['sweep']['rust_block_cv']['MAE']:.1f} (A {metrics['sweep']['rust_block_cv']['MAE_groupA']:.1f}, B {metrics['sweep']['rust_block_cv']['MAE_groupB']:.1f}), the first sign that several receivers help.")
H2("5.2 Version 2: route by group, compare with clean iron")
P(f"A classifier first decided which group a reading came from (accuracy {metrics['single_angle_v2_group_routed_ref_norm']['rust_block_cv']['router_accuracy'] * 100:.2f}%). The reading was then divided by that group's clean-iron field at the same angle, so the model saw only the change caused by rust, and a separate boosted-tree model per group predicted rust. "
  f"Error fell to {metrics['single_angle_v2_group_routed_ref_norm']['rust_block_cv']['MAE']:.2f} (A {metrics['single_angle_v2_group_routed_ref_norm']['rust_block_cv']['MAE_groupA']:.2f}, B {metrics['single_angle_v2_group_routed_ref_norm']['rust_block_cv']['MAE_groupB']:.2f}).")
P("Problem found in use: the model treated every reading on its own, so moving the angle of the same values changed the estimate, and readings from several receivers of one sample could not be combined into one answer. That is not how the measurement works: one sample has one rust level, seen by many receivers.")
H2("5.3 Version 3: match the whole sample against the recorded fields")
P("Version 3 inverts the recorded rust-to-field map directly. It needs no training beyond the data itself, it gives the same answer however the readings are ordered, and it naturally combines any number of receivers. It is the model used by the website and is described in full in the next section.")
IMG(F["versions"], cap="Figure 5. Average error per model version. v1 and v2 used rust-block cross-validation; v3 uses the stricter held-out test (own file and ±1% rust hidden), so its single-reading numbers are not lower by construction.")

# 6 maths
H1("6. The final model: mathematics and algorithm")
H2("6.1 A reading as a vector")
P("A reading at receiver angle θ is written as a point in four dimensions:")
EQ(E["q"])
P("A sample is a set of M readings at angles θ<sub>1</sub> … θ<sub>M</sub>, all of the same iron sample.")
H2("6.2 The recorded field at the same angle")
P("For every file f and rust level r the data gives the field E<sub>f,r</sub>(θ) at the 99 receiver angles. A reading at an angle between two receivers θ<sub>i</sub> and θ<sub>i+1</sub> is compared with a linear interpolation of the two neighbours:")
EQ(E["interp"])
H2("6.3 Matching all readings at once")
P("For each recorded sample (f, r) the mismatch with the readings is the mean squared distance over all readings, each compared at its own angle:")
EQ(E["d2"])
P("A rust level only fits well if it explains the field at every receiver used. With one reading, many rust levels fit; each added receiver rules out the ones that happened to match by chance (Figure 6). Distances are divided by a scale s<sub>g</sub> per group so that warning thresholds mean the same in both groups:")
EQ(E["scale"])
IMG(F["valley"], cap="Figure 6. The mismatch valley for the file 1 test sample (true rust 47.3%): with one receiver the valley is wide and shallow; with three and five receivers it narrows around the true value. Thin lines are the raw mismatch, thick lines a moving average.")
H2("6.4 Choosing the setup group")
P("The mismatch is computed for the files of both groups; the group whose best match is closest is used:")
EQ(E["group"])
H2("6.5 The estimate: weighted nearest neighbours")
P("The k recorded samples with the smallest mismatch (across the chosen group's files and all rust levels) are averaged, closer ones weighing more:")
EQ(E["knn"])
P("A single reading is noisier, so it averages more neighbours (k = 40). The estimate for each reading on its own is also computed and shown, so a reading that disagrees with the rest can be spotted.")
H2("6.6 The likely range")
P("The range is the estimate plus or minus q<sub>80</sub>, the error that 80% of held-out test samples stayed within, for the same group and number of readings (Table 2, from <i>train_v3.py</i>):")
EQ(E["range"])
H2("6.7 Checks on the input")
B(["<b>No match.</b> If a reading's smallest scaled distance to any recorded field at its angle is 0.25 or more, the site says it matches nothing in the dataset and gives no reliable estimate. Between 0.12 and 0.25 it warns that the estimate may be less accurate.",
   "<b>Mistyped value.</b> When a reading does not match, the site checks whether three of its four numbers match a recorded sample almost exactly (scaled distance below 0.01). If so, it names the fourth value as the likely typo and shows the value expected there.",
   "<b>Disagreeing reading.</b> If a reading on its own points more than 30 points away from the combined estimate (95% of genuine readings stay within that), it is marked so the user can check it belongs to the same sample.",
   "<b>Pasted twice.</b> Two identical values within one reading, or the same reading saved twice, are flagged."])

# 7 validation
H1("7. Validation")
H2("7.1 How the model was tested")
B(["<b>Held-out calibration</b> (<i>train_v3.py</i>): for each group and each number of receivers M (1, 2, 3, 4, 5, 8, 12, 25, 50, 99), 400 random test samples were drawn: a random file, rust level and set of M evenly spaced receivers. Each was estimated with its own file hidden <b>and</b> every rust level within ±1% of the truth hidden, so the answer could not come from a near-copy. These results set the website's ranges.",
   "<b>Website verification</b> (<i>verify_website_v3.py</i>): 200 single readings taken straight from the Excel files (120 group A, 80 group B) and 300 multi-receiver samples (3, 5 and 99 receivers) were sent to the running website's held-out mode, and the answers were compared with the true rust.",
   "<b>Leave-one-file-out and rust-block cross-validation</b> for versions 1 and 2 (Section 5).",
   "<b>Hand tests</b> with test packs entered through the website by the user (Section 10)."])
P("Estimates on readings copied directly from the files are exact (the model contains those readings), so the website also offers the held-out answer when a dataset sample is loaded. Only held-out numbers are used as accuracy in this report.", "note")
H2("7.2 Results")
rows = [["Group", "Receivers", "Average error", "Median error", "80% of errors below", "Within ±5", "Within ±10"]]
for g in ("A", "B"):
    for m in ("1", "2", "3", "5", "8", "25", "99"):
        c = calib[g][m]; rows.append([g, m, f1(c["mae"]), f1(c["median"]), f1(c["q80"]), f"{c['within5'] * 100:.0f}%", f"{c['within10'] * 100:.0f}%"])
TBL(rows, [0.1, 0.13, 0.16, 0.16, 0.19, 0.13, 0.13])
P("Table 2. Held-out calibration of the final model (400 test samples per row; errors in rust percentage points).", "cap")
IMG(F["recv"], cap="Figure 7. Error against the number of receivers. Group A improves quickly up to about 5 receivers and then levels off near 2.6–2.9 points; group B stays near 10 points.")
TBL([["Test", "Group A average error", "Group B average error", "True value inside the range"],
     ["1 receiver (200 readings)", f1(vs["A"]["new_mae"]), f1(vs["B"]["new_mae"]), f"{vs['all']['new_in_range'] * 100:.0f}%"],
     ["3 receivers (100 samples)", f1(vm["A_3"]["mae"]), f1(vm["B_3"]["mae"]), f"A {vm['A_3']['in_range'] * 100:.0f}%, B {vm['B_3']['in_range'] * 100:.0f}%"],
     ["5 receivers (100 samples)", f1(vm["A_5"]["mae"]), f1(vm["B_5"]["mae"]), f"A {vm['A_5']['in_range'] * 100:.0f}%, B {vm['B_5']['in_range'] * 100:.0f}%"],
     ["99 receivers (100 samples)", f1(vm["A_99"]["mae"]), f1(vm["B_99"]["mae"]), f"A {vm['A_99']['in_range'] * 100:.0f}%, B {vm['B_99']['in_range'] * 100:.0f}%"]],
    [0.3, 0.22, 0.22, 0.26])
P("Table 3. Website verification through the running site's held-out mode (<i>reports/website_verification_v3.md</i>).", "cap")
IMG(F["scatter"], cap="Figure 8. Held-out estimate against true rust. With 5 receivers group A points sit close to the diagonal; group B points scatter widely.")
IMG(F["bins"], cap="Figure 9. Single-reading error by rust level. Group B is weaker everywhere; there is no rust range where either group fails completely.")

# 8 limits
H1("8. Limitations")
B([f"<b>Group B setups (files 5, 7, 8, 9) are imprecise.</b> Rust changes their field by only {sensB:.1f}%, about the same as the difference between their files, so even 99 receivers leave about ±10 points.",
   "<b>One reading is ambiguous.</b> A single receiver gives about ±5 points on group A at best. Use 5 to 10 receivers spread evenly around the ring; more than that adds little.",
   "<b>All readings must come from the same sample.</b> The model assumes one rust level for all readings. A reading from another sample that differs by 30 points or more is flagged, but one that differs by only 10–20 points cannot be detected statistically (tested).",
   "<b>One rust value per sample.</b> The data labels each rust column for the whole sample, so the model cannot say whether rust differs by direction.",
   "<b>Only setups like the recorded ones.</b> The model can only recognise fields that resemble the 10 recorded setups. A different frequency, sample shape or receiver distance would need new recordings; readings far from the data get no estimate.",
   "<b>Interpolation between receivers.</b> Angles between receivers use linear interpolation over 3.64°, which is accurate for these smooth patterns but not exact.",
   "<b>Recorded rust realisations.</b> Each group has only 6 or 4 examples of how rust can progress. A real sample that rusts differently from all of them will be estimated less accurately than the held-out tests suggest."])

# 9 website
H1("9. The website")
P("The website is a local Flask application (<i>web/app.py</i>) with a single-page front end (<i>web/static/</i>: index.html, style.css, app.js, tabs.js). Charts use Chart.js and equations KaTeX, both loaded from a CDN, so those two need an internet connection; estimates work without it.")
H2("9.1 Running it")
B(["Double-click <b>Open Rust Detector.bat</b> in C:\\Rust-Detector. It starts the server in the background if it is not already running (no window to keep open; output goes to <i>reports/web.log</i>) and opens <b>http://127.0.0.1:5000</b>.",
   "Double-click <b>Stop Rust Detector.bat</b> to stop the server.",
   "Manually: <font name='Mono'>python web/app.py</font>, then open http://127.0.0.1:5000. Packages: <font name='Mono'>pip install -r requirements.txt</font>."])
H2("9.2 Tabs")
TBL([["Tab", "What it does"],
     ["Detector", "Enter readings (type, paste an Excel row, or a complex value like 0.12−0.34i), drag the angle marker on the ring, and get the estimate, the 80% range, the typical error, the matched setup and warnings. Save &amp; next adds receivers of the same sample; saved readings can be clicked to edit; Finish sample stores it. A live scene shows waves from the transmitter scattering off a bar that visibly rusts with the estimate. Charts show each reading's own estimate, error against receivers, and the field against rust."],
     ["How it works", "Walks through one estimate in four steps (readings, compare, combine, estimate) with the real mismatch curves; Play adds receivers one by one."],
     ["What's happening", "A rust slider changes the bar, the scattered waves and the recorded field pattern; a chart shows the field at one receiver against rust."],
     ["Data explorer", "Browse any file, rust level and receiver: field around the ring and against rust, as strength, phase, real or imaginary part. Copy a row or send it to the Detector."],
     ["Accuracy", "Held-out results for 1, 3, 5 and 99 receivers: summary numbers, estimate against truth, error by rust level, error against receivers. Includes Check against the dataset, which loads a recorded sample and shows the live and held-out estimates."],
     ["History", "Finished samples kept in the browser: reopen, delete, download as CSV, print or save as PDF."],
     ["Help &amp; about", "How to enter data, paste formats, one rust value per sample, receivers and angles, limits."]], [0.18, 0.82])
H2("9.3 Server endpoints")
TBL([["Endpoint", "Purpose"],
     ["POST /api/predict", "Readings in, estimate out (rust, range, group, typical error, each reading's own estimate, per-reading checks). Optional holdout {file, rust} hides that file and ±1% rust."],
     ["POST /api/mismatch", "Mismatch curves for the first 1..M readings (How it works tab)."],
     ["GET /api/sample", "Readings of one recorded sample: file, rust level, number of receivers."],
     ["GET /api/field, /api/filecurve", "Field of one file around the ring, or at one receiver across all rust levels (Data explorer)."],
     ["GET /api/pattern, /api/curve", "Group-average field patterns and field-against-rust curves."],
     ["GET /api/calibration, /api/accuracy, /api/meta", "Held-out results, verification rows, angles and groups."]], [0.3, 0.7])
for n_, (k, cap) in enumerate((("detector", "Detector tab"), ("how", "How it works tab"), ("physics", "What's happening tab"), ("accuracy", "Accuracy tab")), start=10):
    p = f"{FIG}/shot_{k}.png"
    if os.path.exists(p): IMG(p, width=W * 0.92, cap=f"Figure {n_}. {cap} of the website.")

# 10 files / reproduce
H1("10. Project files and how to reproduce")
TBL([["Path", "Contents"],
     ["E-Field Data/", "The 20 original Excel files"],
     ["load_data.py", "Reads the Excel files into data/efield.npz"],
     ["features.py, train.py", "Version 1 features, training, rust-block and leave-one-file-out validation (reports/metrics.json)"],
     ["model_v2.py, train_v2.py", "Version 2 (group routing, clean-iron normalisation)"],
     ["model_v3.py", "Final model: RustModelV3 (matching, estimate, range)"],
     ["train_v3.py", "Held-out calibration, writes models/v3_calibration.json"],
     ["verify_website_v3.py", "Website verification, writes reports/website_verification_v3*"],
     ["predict.py", "Command line: python predict.py ex_re ex_im ey_re ey_im angle [...]"],
     ["web/", "Website (app.py, serve.py, static/)"],
     ["Open / Stop Rust Detector.bat, run_website.bat", "Start and stop the website"],
     ["reports/test_pack.csv, test_pack2.csv, test_samples.csv", "Hand-test samples with expected results"],
     ["make_report.py", "Builds this report"]], [0.38, 0.62])
H2("Reproduce from scratch")
st.append(Paragraph("pip install -r requirements.txt<br/>python load_data.py<br/>python train.py &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;# version 1 results<br/>python train_v2.py &nbsp;&nbsp;# version 2 results<br/>python train_v3.py &nbsp;&nbsp;# held-out calibration of the final model<br/>python web/app.py &nbsp;&nbsp;# then run verify_website_v3.py in a second window<br/>python make_report.py", S["code"]))
H2("Test packs")
TBL([["Sample", "Receivers", "True rust", "Site result (live)", "Likely range", "Held-out estimate"],
     ["File 1", "5 (0°, 72.7°, 145.5°, 218.2°, 290.9°)", "47.3%", "47.3%", "43–52%", "45.3%"],
     ["File 2", "5 (18.2°, 90.9°, 163.6°, 236.4°, 309.1°)", "30.4%", "30.4%", "26–35%", "36.0%"],
     ["File 4", "5 (25.5°, 98.2°, 170.9°, 240.0°, 312.7°)", "70.0%", "70.0%", "65–75%", "66.9%"],
     ["File 7", "5 (40.0°, 112.7°, 185.5°, 254.5°, 327.3°)", "20.0%", "20.0%", "0–40%", "32.2%"]], [0.1, 0.36, 0.12, 0.15, 0.13, 0.14])
P("Each row of the packs is angle, E<sub>x</sub> real, E<sub>x</sub> imaginary, E<sub>y</sub> real, E<sub>y</sub> imaginary and can be pasted straight into the Detector. Live results equal the truth because the rows come from the files; the held-out column is what a never-seen sample would give.", "cap")

# 11 bugs
H1("11. Problems found and fixed")
TBL([["Problem", "Cause", "Fix"],
     ["0.4% reading gave 45.2%", "Input typo: E<sub>y</sub> imaginary had been copied from E<sub>x</sub> imaginary", "Mistyped-value check names the suspect box and the expected value"],
     ["Changing only the angle changed the estimate (v2)", "Each reading was estimated on its own", "Version 3 matches all readings of one sample together"],
     ["File 1 pack gave 37.4% instead of 47.3%", "A preloaded example sample was mixed with the user's readings", "The page starts empty; typing after a loaded sample starts a new sample"],
     ["A sample gave 37.7%", "Readings of two samples mixed in a stale cached page", "No-cache headers; explicit Save &amp; next, Finish sample and Past samples flow"],
     ["Estimate saved readings straight away", "Estimate and save were one action", "Separate Estimate and Save &amp; next buttons; saved readings editable"],
     ["Hidden panels still showing", "CSS display rules overrode the hidden attribute", "Global [hidden] rule"],
     ["Degree sign garbled", "Files written in the Windows code page", "All files written as UTF-8"],
     ["Pasted values rejected", "Excel formats: − sign, decimal comma, E-notation, complex values", "Forgiving parser, row paste, inline messages"],
     ["Link stopped working", "The server was tied to a console or a test session and stopped; localhost could stall on IPv6", "Background server (pythonw, log file), launcher and stop shortcuts, 127.0.0.1"]], [0.28, 0.36, 0.36])

# 12 next
H1("12. Recommended next steps")
B(["<b>Test on real measurements.</b> All results so far are on the recorded files. A few samples with known rust, measured with the same setup, would show how well the model transfers.",
   "<b>Record more rust realisations.</b> Each group has only 6 or 4 examples of how rust can progress; more would narrow the error, especially for group B.",
   "<b>Record the setup.</b> Frequency, sample size and receiver distance would allow a physics model to check the data and to extend it to other setups.",
   "<b>Directional rust.</b> If rust can differ by direction, data labelled per direction would be needed to estimate it.",
   "<b>Choose receiver positions.</b> The data could be used to find which 5 to 10 directions are most informative for each group.",
   "<b>Bundle the chart libraries</b> with the website so its charts also work with no internet connection."])

doc.multiBuild(st)
print("written Rust_Detector_Report.pdf")
