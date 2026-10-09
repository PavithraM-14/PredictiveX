"""Simulated machine: wraps the shared degradation generator and converts z-space to physical units."""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ml.config import SENSOR_ORDER
from ml.data_generation.degradation import MachineSignalGenerator
from ml.preprocessing.cleaning import from_z

MODES = ("normal", "degradation", "failure")


@dataclass
class SimSensor:
    sensor_type: str
    unit: str
    normal_min: float
    normal_max: float


class SimMachine:
    def __init__(self, machine_id: int, name: str, sensors: list[SimSensor], rng: np.random.Generator,
                 glitch_prob: float = 0.004, fault_type: str | None = None):
        self.machine_id = machine_id
        self.name = name
        self.sensors = {s.sensor_type: s for s in sensors}
        self.gen = MachineSignalGenerator(rng, fault_type=fault_type, glitch_prob=glitch_prob)
        self.mode = "normal"

    def set_mode(self, mode: str, life_frames: float = 200.0, fault_type: str | None = None) -> None:
        if mode not in MODES:
            raise ValueError(f"unknown mode {mode!r}")
        if fault_type:
            self.gen.fault_type = fault_type
        self.mode = mode
        if mode == "normal":
            self.gen.reset()
        elif mode == "degradation":
            self.gen.reset()
            self.gen.start_degradation(life_frames=life_frames)
        else:  # failure: strong abnormal pattern, races to failure
            self.gen.reset()
            self.gen.start_degradation(life_frames=25.0, sudden=True)

    def tick(self) -> dict[str, float]:
        """One sampling instant: physical value for every sensor this machine has."""
        z = self.gen.step()
        out: dict[str, float] = {}
        for i, st in enumerate(SENSOR_ORDER):
            s = self.sensors.get(st)
            if s is None:
                continue
            v = from_z(float(z[i]), s.normal_min, s.normal_max)
            out[st] = round(max(v, 0.0), 4)
        return out

    def status(self) -> dict:
        g = self.gen.state
        return {
            "machine_id": self.machine_id, "name": self.name, "mode": self.mode,
            "sim_state": g.mode, "fault_type": self.gen.fault_type,
            "progress": round(g.progress, 3) if g.mode != "normal" else 0.0,
        }
