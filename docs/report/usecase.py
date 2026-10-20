"""UML use case diagram of PredictiveX (matplotlib, white background).   python docs/report/usecase.py"""
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Ellipse, FancyArrowPatch, Rectangle

OUT = Path(__file__).resolve().parent / "img"
plt.rcParams.update({"font.family": ["Times New Roman", "DejaVu Serif"], "savefig.dpi": 300})
INK, GRAY = "#111111", "#666666"

W, H = 7.4, 9.4
fig = plt.figure(figsize=(W, H))
ax = fig.add_axes([0, 0, 1, 1])
ax.set_xlim(0, W * 10)
ax.set_ylim(0, H * 10)
ax.axis("off")


def actor(x, y, label, dashed=False):
    ls = "--" if dashed else "-"
    ax.add_patch(Ellipse((x, y + 9.2), 3.0, 3.0, fc="white", ec=INK, lw=1.1, ls=ls))
    for a, b, c, d in [(x, y + 7.7, x, y + 3.4), (x - 3.0, y + 6.3, x + 3.0, y + 6.3), (x, y + 3.4, x - 2.6, y - 0.4), (x, y + 3.4, x + 2.6, y - 0.4)]:
        ax.plot([a, c], [b, d], color=INK, lw=1.1, ls=ls)
    ax.text(x, y - 1.6, label, ha="center", va="top", fontsize=9.5, fontweight="bold", linespacing=1.2)


UC = {}


def uc(key, x, y, text, w=26, h=3.9):
    ax.add_patch(Ellipse((x, y), w, h, fc="white", ec=INK, lw=0.95))
    ax.text(x, y, text, ha="center", va="center", fontsize=8.6, linespacing=1.1)
    UC[key] = (x, y, w, h)


def line(p, key, side="L"):
    x, y, w, h = UC[key]
    q = (x - w / 2 + 0.6, y) if side == "L" else (x + w / 2 - 0.6, y)
    ax.plot([p[0], q[0]], [p[1], q[1]], color=INK, lw=0.7)


def arrow(p, q, dashed=True, rad=0.0, label=None, lp=None, rot=0):
    ax.add_patch(FancyArrowPatch(p, q, arrowstyle="-|>", mutation_scale=9, lw=0.8, color=INK, ls="--" if dashed else "-", connectionstyle=f"arc3,rad={rad}"))
    if label:
        ax.text(lp[0], lp[1], label, fontsize=7.4, ha="center", va="center", rotation=rot, style="italic")


# system boundary
ax.add_patch(Rectangle((12, 3.0), 50, 89.0, fc="white", ec=INK, lw=1.5))
ax.text(37, 89.6, "PredictiveX - Predictive Maintenance System", ha="center", va="center", fontsize=10.5, fontweight="bold")

XM = 27  # main column
STEP = 4.35
y = 84.0
admin_cases = [("users", "Manage users and roles"), ("mach", "Manage machines and sensors"), ("thr", "Configure thresholds\nand normal ranges"),
               ("wo", "Create and assign\nwork order"), ("rep", "View reports and\ncost / ROI"), ("mod", "View model analytics")]
for k, t in admin_cases:
    uc(k, XM, y, t)
    y -= STEP
y -= 1.4
ax.plot([13, 61], [y + 4.2, y + 4.2], color="#bbbbbb", lw=0.7, ls=":")
shared = [("login", "Log in (JWT)"), ("dash", "Monitor live dashboard"), ("expl", "View explainable alert (SHAP)"), ("alerts", "View alerts"),
          ("ack", "Acknowledge alert"), ("rul", "View RUL and risk level")]
for k, t in shared:
    uc(k, XM, y, t)
    y -= STEP
y -= 1.4
ax.plot([13, 61], [y + 4.2, y + 4.2], color="#bbbbbb", lw=0.7, ls=":")
eng = [("mywo", "View assigned work orders"), ("start", "Start work order"), ("done", "Complete work order\nwith notes"), ("notif", "Receive assignment\nnotification")]
y_eng0 = y
for k, t in eng:
    uc(k, XM, y, t)
    y -= STEP

# internal / device use cases (right column inside the boundary, aligned with the engineer block)
XR = 52.0
uc("send", XR, y_eng0, "Send sensor\nreadings", w=17, h=4.6)
uc("detect", XR, y_eng0 - 8.0, "Detect anomaly,\npredict RUL", w=17, h=4.6)
uc("gen", XR, y_eng0 - 16.0, "Generate alert and\nexplanation", w=17, h=4.6)
arrow((XR, y_eng0 - 2.3), (XR, y_eng0 - 8.0 + 2.3), label="<<include>>", lp=(XR + 5.6, y_eng0 - 5.15), rot=0)
arrow((XR, y_eng0 - 8.0 - 2.3), (XR, y_eng0 - 16.0 + 2.3), label="<<include>>", lp=(XR + 5.6, y_eng0 - 13.15), rot=0)

# extend: explainable alert and acknowledge both extend "View alerts" (curved arrows on the right edge)
xa, ya, wa, ha_ = UC["alerts"]
for key in ("expl", "ack"):
    xe, ye, we, he = UC[key]
    ax.add_patch(FancyArrowPatch((xe + we / 2 - 0.2, ye + (0.9 if ye < ya else -0.9)), (xa + wa / 2 - 0.2, ya + (-0.9 if ye < ya else 0.9)), arrowstyle="-|>",
                                 mutation_scale=9, lw=0.8, color=INK, ls="--", connectionstyle="arc3,rad=-0.9" if ye > ya else "arc3,rad=0.9"))
    ax.text(xe + we / 2 + 4.6, (ye + ya) / 2, "<<extend>>", fontsize=7.4, style="italic", ha="center", va="center")

# actors (left)
yadm = (UC["users"][1] + UC["rep"][1]) / 2 - 4.0
yuser = (UC["login"][1] + UC["ack"][1]) / 2 - 3.0
yeng = (UC["mywo"][1] + UC["notif"][1]) / 2 - 4.0
actor(5.5, yadm, "System\nAdministrator")
actor(5.5, yuser, "Authenticated\nUser", dashed=True)
actor(5.5, yeng, "Maintenance\nEngineer")
# generalisation arrows (specialised -> general): hollow triangle at the general actor
for p, q in [((5.5, yadm - 4.6), (5.5, yuser + 11.3)), ((5.5, yeng + 11.0), (5.5, yuser - 4.8))]:
    ax.add_patch(FancyArrowPatch(p, q, arrowstyle="-|>", mutation_scale=13, lw=1.0, fc="white", ec=INK))
# actor associations
for k, _ in admin_cases:
    line((8.5, yadm + 6.5), k)
for k, _ in shared:
    line((8.5, yuser + 6.5), k)
for k, _ in eng:
    line((8.5, yeng + 6.5), k)

# actors (right)
actor(69.0, y_eng0 + 5.0, "Sensor / Machine\n(or simulator)")
actor(69.0, y_eng0 - 15.0, "ML Engine\n(system actor)")
ax.plot([66.2, 52.0 + 8.2], [y_eng0 + 11.0, y_eng0 + 0.5], color=INK, lw=0.7)
ax.plot([66.2, 52.0 + 8.2], [y_eng0 - 9.0, y_eng0 - 7.5], color=INK, lw=0.7)
ax.plot([66.2, 52.0 + 8.2], [y_eng0 - 9.0, y_eng0 - 15.5], color=INK, lw=0.7)

# legend
ax.plot([14, 20], [6.6, 6.6], color=INK, lw=0.8)
ax.text(21.5, 6.6, "association", fontsize=8, va="center")
ax.add_patch(FancyArrowPatch((14, 4.4), (20, 4.4), arrowstyle="-|>", mutation_scale=9, lw=0.8, color=INK, ls="--"))
ax.text(21.5, 4.4, "include / extend", fontsize=8, va="center")
ax.add_patch(FancyArrowPatch((38, 6.6), (44, 6.6), arrowstyle="-|>", mutation_scale=11, lw=1.0, fc="white", ec=INK))
ax.text(45.5, 6.6, "generalisation (actor inherits)", fontsize=8, va="center")

fig.savefig(OUT / "usecase.png", facecolor="white")
print("saved usecase, lowest use case y =", y)
