"""Layered architecture diagram (matplotlib, white background).   python docs/report/arch.py"""
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, Rectangle

OUT = Path(__file__).resolve().parent / "img"
plt.rcParams.update({"font.family": ["Times New Roman", "DejaVu Serif"], "savefig.dpi": 300})
INK, LIGHT, ACCENT = "#111111", "#f3f3f3", "#1f4e79"

fig = plt.figure(figsize=(6.5, 8.6))
ax = fig.add_axes([0, 0, 1, 1])
ax.set_xlim(0, 65)
ax.set_ylim(0, 86)
ax.axis("off")


def box(x, y, w, h, text="", fc="white", fs=8.0, lw=1.0):
    ax.add_patch(Rectangle((x, y), w, h, fc=fc, ec=INK, lw=lw))
    if text:
        ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=fs, linespacing=1.3)


layers = [
    ("PRESENTATION LAYER", 69, ["Administrator dashboard\n(React: machines, alerts, work orders,\nreports, users)",
                                "Maintenance engineer app\n(mobile-first React: my work orders,\nmy machines, my alerts)"]),
    ("APPLICATION LAYER", 52, ["FastAPI REST API\nJWT login, role-based access", "WebSocket manager\nlive readings, predictions,\nalerts, notifications",
                               "Work-order and\nnotification service"]),
    ("INTELLIGENCE LAYER", 35, ["Preprocessing\nclean, scale,\nfeatures", "Isolation\nForest\n(anomaly)", "Random Forest\n(RUL, optional\nGRU)", "SHAP\nexplainer",
                                "Risk engine,\nrecommendation,\nalerts"]),
    ("DATA INGESTION LAYER", 18, ["MQTT broker (Mosquitto)\ntopic predictivex/machines/\n{id}/sensors/{type}", "REST endpoint\nPOST /ingest/readings\n(X-API-Key)"]),
    ("DATA SOURCE AND STORAGE", 1, ["Industrial machines and sensors\n(temperature, vibration, pressure,\ncurrent, speed, load) or simulator",
                                    "Relational database\nMySQL / PostgreSQL (SQLite for dev):\nreadings, predictions, alerts,\nwork orders"]),
]
H = 12.5
for title, y, items in layers:
    box(1.5, y, 62, H + 2.5, fc=LIGHT)
    ax.text(2.8, y + H + 0.1, title, fontsize=8.6, fontweight="bold", color=ACCENT, va="center")
    n = len(items)
    gap = 1.4
    bw = (62 - 2.8 - gap * (n - 1)) / n
    for i, t in enumerate(items):
        box(1.5 + 1.4 + i * (bw + gap), y + 0.9, bw, H - 2.3, t, fs=7.6 if n >= 5 else 8.2)

for (_, yu, _), lab in zip(layers[:-1], ["HTTPS / WebSocket", "calls and events", "readings in, predictions out", "stored and published"]):
    ax.add_patch(FancyArrowPatch((33, yu), (33, yu - 2.0), arrowstyle="<|-|>", mutation_scale=9, lw=1.1, color=INK))
    ax.text(34.4, yu - 1.0, lab, fontsize=7.4, va="center", style="italic")

fig.savefig(OUT / "architecture.png", facecolor="white")
print("saved architecture")
