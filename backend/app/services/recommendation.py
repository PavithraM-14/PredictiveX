"""Maintenance recommendation layer (explicit rules -- no ML, no randomness).

Selection logic
  1. Which sensors are responsible?  The SHAP-ranked factors (top 2 by contribution).
  2. What is wrong with each?        Its state: HIGH / LOW / UNSTABLE, derived from the observed
                                     deviation z (normal-range units) and the dominant feature kind.
  3. How urgent?                     The risk level, plus the predicted RUL when available.
"""
from __future__ import annotations

from dataclasses import dataclass

# (sensor, state) -> action.  state: high | low | unstable
ACTIONS: dict[tuple[str, str], str] = {
    ("vibration", "high"): "Inspect bearings and shaft alignment; check for imbalance or loose mountings",
    ("vibration", "unstable"): "Inspect bearings, coupling and mounting for looseness or intermittent contact",
    ("vibration", "low"): "Verify the vibration sensor and its mounting",
    ("temperature", "high"): "Inspect the cooling system, lubrication and thermal components",
    ("temperature", "unstable"): "Inspect cooling flow and lubrication for intermittent faults",
    ("temperature", "low"): "Verify the temperature sensor and process heat input",
    ("pressure", "high"): "Inspect pressure regulation, relief valve and discharge line for blockage",
    ("pressure", "low"): "Inspect pressure regulation, suction side, seals and pump wear for leakage",
    ("pressure", "unstable"): "Inspect pressure regulation and the pump system (cavitation, valves, seals)",
    ("current", "high"): "Check motor windings, supply voltage balance and mechanical overload",
    ("current", "unstable"): "Check electrical connections and motor drive for intermittent faults",
    ("current", "low"): "Check for loss of load or a supply/coupling problem",
    ("speed", "low"): "Inspect drive, coupling and speed controller for slip or overload",
    ("speed", "high"): "Check the speed controller / VFD settings",
    ("speed", "unstable"): "Inspect drive and speed controller for hunting or slip",
    ("load", "high"): "Review operating load; check for process overload or a blocked line",
    ("load", "low"): "Review process demand; check for loss of load",
    ("load", "unstable"): "Review process demand for cycling or surging load",
}
GENERIC = "Run a general condition inspection of the machine"

FEATURE_STATE = {"roll_std": "unstable"}


def sensor_state(z: float | None, dominant_kind: str | None) -> str:
    if dominant_kind == "roll_std":
        return "unstable"
    if z is None:
        return "high"
    return "low" if z < 0 else "high"


def describe_factor(sensor_type: str, state: str, value: float | None, unit: str, lo: float | None, hi: float | None) -> str:
    name = sensor_type.capitalize()
    shown = f"{value:.2f} {unit}".strip() if value is not None else "n/a"
    rng = f" (normal {lo:g}-{hi:g} {unit})".rstrip() if lo is not None and hi is not None else ""
    if state == "unstable":
        return f"{name} is unstable / fluctuating, now {shown}{rng}"
    if state == "low":
        return f"{name} below normal range: {shown}{rng}"
    if value is not None and lo is not None and hi is not None and lo <= value <= hi:
        return f"{name} trending up within normal range: {shown}{rng}"
    return f"{name} above normal range: {shown}{rng}"


@dataclass
class Recommendation:
    text: str
    action_type: str  # suggested maintenance type: inspection | repair


def recommend(level: str, factors: list[dict], rul_hours: float | None, rul_at_cap: bool) -> Recommendation:
    """`factors`: SHAP-ranked dicts with keys sensor_type, state (most important first)."""
    if level == "LOW":
        return Recommendation("Normal monitoring. No maintenance action required.", "inspection")

    actions: list[str] = []
    for f in factors[:2]:
        a = ACTIONS.get((f["sensor_type"], f["state"]))
        if a and a not in actions:
            actions.append(a)
    body = "; ".join(actions) if actions else GENERIC

    horizon = f" before the predicted failure (~{rul_hours:.0f} h)" if rul_hours is not None and not rul_at_cap else ""
    if level == "MEDIUM":
        text = f"Schedule an inspection: {body}."
        kind = "inspection"
    elif level == "HIGH":
        text = f"Inspect equipment soon: {body}. Schedule maintenance{horizon}."
        kind = "inspection"
    else:
        text = f"Immediate maintenance recommended: {body}. Consider stopping the machine{horizon}."
        kind = "repair"
    return Recommendation(text[0].upper() + text[1:], kind)
