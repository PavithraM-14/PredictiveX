"""Stateful machine-signal generator shared by the live simulator and the training-data builder.

Signals are produced in normal-range units ("z-space", see ml/config.py). The simulator converts
them to physical units with each sensor's configured range; the training pipeline uses them
directly. Because both use *this* generator, the models are trained on exactly the behaviours the
demo simulator can produce -- which also means evaluation on it says nothing about real plants
(see docs/MODELS.md).

Behaviours modelled
-------------------
* normal operation: baseline + AR(1) load cycle (coupled into current/temperature) + sensor noise
* gradual degradation: a health index h in [0, 1] rises with an accelerating curve; a fault
  profile decides which sensors drift (bearing wear -> vibration & temperature, overheating,
  pressure instability)
* sudden abnormal behaviour / failure: h jumps to a high level and races to failure
* sensor glitches: isolated single-sample spikes (to exercise outlier handling)
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from ..config import N_SENSORS, SENSOR_INDEX

# amplitude (in z units at h = 1) per fault type
FAULT_PROFILES: dict[str, dict[str, float]] = {
    "bearing": {"vibration": 3.6, "temperature": 1.3, "current": 0.6, "speed": -0.15, "pressure_noise": 1.0, "pressure_drift": 0.0},
    "overheat": {"temperature": 2.4, "vibration": 1.2, "current": 1.1, "speed": -0.25, "pressure_noise": 0.5, "pressure_drift": 0.0},
    "pressure": {"vibration": 1.2, "temperature": 0.9, "current": 0.5, "speed": -0.10, "pressure_noise": 5.0, "pressure_drift": -1.6},
}
FAULT_TYPES = tuple(FAULT_PROFILES)

BASE_NOISE = np.array([0.055, 0.10, 0.06, 0.055, 0.03, 0.06])  # per sensor, in z units (normal state)


@dataclass
class SignalState:
    mode: str = "normal"          # normal | degrading | failed
    health: float = 0.0           # h in [0, 1]
    progress: float = 0.0         # 0..1 through the degradation phase
    life_frames: float = 200.0
    h0: float = 0.0               # health jump at the start of degradation (sudden faults)
    gamma: float = 1.8
    frames_since_start: int = 0


class MachineSignalGenerator:
    def __init__(self, rng: np.random.Generator | None = None, fault_type: str | None = None,
                 glitch_prob: float = 0.004):
        self.rng = rng or np.random.default_rng()
        self.glitch_prob = glitch_prob
        self.fault_type = fault_type or self.rng.choice(FAULT_TYPES)
        self.bias = self.rng.normal(0.0, 0.07, N_SENSORS)      # per-machine baseline offset
        self.amp_scale = float(self.rng.uniform(0.8, 1.25))    # how severe this machine's fault is
        self.load_z = 0.0
        self.t = 0
        self.state = SignalState()

    # ------------------------------------------------------------------ control
    def reset(self, fault_type: str | None = None) -> None:
        """Back to healthy operation (e.g. after maintenance)."""
        self.state = SignalState()
        if fault_type:
            self.fault_type = fault_type

    def start_degradation(self, life_frames: float = 200.0, sudden: bool = False, gamma: float | None = None) -> None:
        s = self.state
        s.mode = "degrading"
        s.progress = 0.0
        s.frames_since_start = 0
        if sudden:  # failure simulation: strong abnormal pattern, short remaining life
            s.h0 = float(self.rng.uniform(0.55, 0.75))
            s.life_frames = float(max(8.0, life_frames))
            s.gamma = 1.0
        else:
            s.h0 = 0.0
            s.life_frames = float(max(20.0, life_frames))
            s.gamma = float(gamma if gamma is not None else self.rng.uniform(1.3, 2.6))
        s.health = s.h0

    def frames_to_failure(self) -> float | None:
        s = self.state
        if s.mode == "degrading":
            return max(0.0, (1.0 - s.progress) * s.life_frames)
        if s.mode == "failed":
            return 0.0
        return None

    # ------------------------------------------------------------------ stepping
    def _advance_health(self) -> None:
        s = self.state
        if s.mode != "degrading":
            return
        s.frames_since_start += 1
        s.progress = min(1.0, s.progress + 1.0 / s.life_frames)
        s.health = s.h0 + (1.0 - s.h0) * (s.progress ** s.gamma)
        if s.progress >= 1.0:
            s.mode, s.health = "failed", 1.0

    def step(self) -> np.ndarray:
        """Advance one frame and return the six sensor values in z-space (SENSOR_ORDER)."""
        self._advance_health()
        rng, s, h = self.rng, self.state, self.state.health
        self.t += 1

        self.load_z = 0.9 * self.load_z + rng.normal(0.0, 0.06)
        self.load_z = float(np.clip(self.load_z, -0.5, 0.5))

        noise = BASE_NOISE * rng.standard_normal(N_SENSORS)
        z = self.bias + noise
        z[SENSOR_INDEX["load"]] += self.load_z
        z[SENSOR_INDEX["current"]] += 0.45 * self.load_z
        z[SENSOR_INDEX["temperature"]] += 0.25 * self.load_z

        if h > 0.0:
            prof = FAULT_PROFILES[self.fault_type]
            a = self.amp_scale
            # sub-linear ramp for the sensors that react first, so the early signature is visible
            z[SENSOR_INDEX["vibration"]] += a * prof["vibration"] * h + 0.6 * h * rng.standard_normal() * BASE_NOISE[1] * 4
            z[SENSOR_INDEX["temperature"]] += a * prof["temperature"] * h
            z[SENSOR_INDEX["current"]] += a * prof["current"] * h
            z[SENSOR_INDEX["speed"]] += a * prof["speed"] * h
            z[SENSOR_INDEX["pressure"]] += (
                a * prof["pressure_drift"] * h
                + 0.25 * prof["pressure_noise"] * h * rng.standard_normal()
                + 0.18 * prof["pressure_noise"] * h * np.sin(2 * np.pi * self.t / 7.0)
            )
            z[SENSOR_INDEX["load"]] += 0.4 * h * rng.standard_normal() * 0.3

        if self.glitch_prob > 0:
            hit = rng.random(N_SENSORS) < self.glitch_prob
            if hit.any():
                z[hit] += rng.choice([-1.0, 1.0], hit.sum()) * rng.uniform(3.0, 6.0, hit.sum())
        return z


# --------------------------------------------------------------------------- training helper
@dataclass
class Run:
    z: np.ndarray                         # (T, 6) raw z-space frames (glitches included)
    health: np.ndarray                    # (T,)
    frames_to_failure: np.ndarray         # (T,) NaN where no failure is scheduled (healthy runs)
    fault_type: str = ""
    onset: int = -1                       # frame index where degradation starts (-1 = never)
    meta: dict = field(default_factory=dict)


def generate_run(rng: np.random.Generator, kind: str = "degrading", healthy_frames: int | None = None,
                 life_frames: float | None = None, post_failure_frames: int = 6,
                 glitch_prob: float = 0.004) -> Run:
    """Simulate one machine life. kind: 'healthy' | 'degrading' | 'sudden'."""
    gen = MachineSignalGenerator(rng, glitch_prob=glitch_prob)
    healthy_frames = int(healthy_frames if healthy_frames is not None else rng.integers(60, 200))
    zs, hs, ttf = [], [], []

    def emit() -> None:
        zs.append(gen.step())
        hs.append(gen.state.health)
        f = gen.frames_to_failure()
        ttf.append(np.nan if f is None else f)

    if kind == "healthy":
        for _ in range(healthy_frames + int(rng.integers(100, 300))):
            emit()
        return Run(np.array(zs), np.array(hs), np.array(ttf), gen.fault_type, -1)

    for _ in range(healthy_frames):
        emit()
    onset = len(zs)
    if kind == "sudden":
        gen.start_degradation(float(rng.uniform(12, 45)), sudden=True)
    else:
        gen.start_degradation(float(life_frames if life_frames is not None else rng.uniform(100, 420)))
    while gen.state.mode == "degrading":
        emit()
    for _ in range(post_failure_frames):
        emit()
    return Run(np.array(zs), np.array(hs), np.array(ttf), gen.fault_type, onset,
               {"kind": kind, "life_frames": gen.state.life_frames})
