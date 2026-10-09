"""Streaming data cleaning: scaling, missing-value handling, outlier handling.

Two layers, so training and production share the *same* logic:

* `StreamCleaner`      - works on z-space vectors (one per frame). Used directly by the training
                         scripts and internally by...
* `MachinePreprocessor`- turns asynchronous physical readings (as they arrive from MQTT/REST)
                         into aligned frames and feeds them to a StreamCleaner.
"""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from datetime import datetime

import numpy as np

from ..config import N_SENSORS, SENSOR_INDEX, SENSOR_ORDER, Z_CLIP


def to_z(value: float, lo: float, hi: float) -> float:
    """Scale a physical value into normal-range units: [-1, 1] == inside the normal range."""
    centre, half = (lo + hi) / 2.0, (hi - lo) / 2.0
    return (value - centre) / half


def from_z(z: float, lo: float, hi: float) -> float:
    centre, half = (lo + hi) / 2.0, (hi - lo) / 2.0
    return centre + z * half


class StreamCleaner:
    """Per-machine cleaning of z-space frames.

    * missing (NaN) -> forward fill (up to `max_ffill` frames), afterwards the nominal value 0
    * isolated spikes -> replaced by the median of recent clean values. A deviation that persists
      for a second consecutive frame is accepted as real (so genuine sudden failures are
      delayed by at most one frame, glitches are removed).
    * physical-plausibility clipping to +-Z_CLIP
    """

    SPIKE_ABS = 1.5      # minimum |z - median| to be considered a spike
    SPIKE_MAD_K = 8.0    # ... and at least this many robust sigmas

    def __init__(self, history: int = 60, median_window: int = 5, max_ffill: int = 5):
        self.history: deque[np.ndarray] = deque(maxlen=history)
        self._median_window = median_window
        self._max_ffill = max_ffill
        self._spike_run = np.zeros(N_SENSORS, dtype=int)
        self._missing_run = np.zeros(N_SENSORS, dtype=int)

    def reset(self) -> None:
        self.history.clear()
        self._spike_run[:] = 0
        self._missing_run[:] = 0

    def process(self, z_raw: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Return (z_clean, spike_mask, missing_mask) for one frame."""
        z = np.array(z_raw, dtype=float)
        prev = self.history[-1] if self.history else np.zeros(N_SENSORS)
        missing = ~np.isfinite(z)
        spikes = np.zeros(N_SENSORS, dtype=bool)

        for i in range(N_SENSORS):
            if missing[i]:
                self._missing_run[i] += 1
                z[i] = prev[i] if self._missing_run[i] <= self._max_ffill else 0.0
                self._spike_run[i] = 0
                continue
            self._missing_run[i] = 0
            if len(self.history) >= 3:
                recent = np.array([h[i] for h in list(self.history)[-self._median_window:]])
                med = float(np.median(recent))
                mad = float(np.median(np.abs(recent - med))) * 1.4826
                dev = abs(z[i] - med)
                if dev > max(self.SPIKE_ABS, self.SPIKE_MAD_K * mad):
                    self._spike_run[i] += 1
                    if self._spike_run[i] < 2:  # first sighting -> treat as glitch
                        spikes[i] = True
                        z[i] = med
                        continue
                self._spike_run[i] = 0
        z = np.clip(z, -Z_CLIP, Z_CLIP)
        self.history.append(z)
        return z, spikes, missing

    def history_array(self) -> np.ndarray:
        return np.array(self.history) if self.history else np.zeros((0, N_SENSORS))


def clean_sequence(z_raw: np.ndarray) -> np.ndarray:
    """Clean a whole run offline with exactly the streaming logic (used for training data)."""
    c = StreamCleaner(history=max(8, 10))
    out = np.empty_like(z_raw, dtype=float)
    for t in range(len(z_raw)):
        out[t] = c.process(z_raw[t])[0]
    return out


@dataclass
class Frame:
    timestamp: datetime
    z: np.ndarray                                   # cleaned, (6,)
    raw: dict[str, float]                           # latest physical values that went into the frame
    observed: np.ndarray                            # (6,) bool: fresh reading in this frame
    spikes: list[str] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)


class MachinePreprocessor:
    """Aligns asynchronous per-sensor readings into fixed-cadence frames for the models."""

    def __init__(self, ranges: dict[str, tuple[float, float]], stale_seconds: float):
        self.ranges = dict(ranges)
        self.stale_seconds = stale_seconds
        self._latest: dict[str, tuple[float, datetime]] = {}
        self.cleaner = StreamCleaner()
        self.last_frame_ts: datetime | None = None
        self.frames = 0
        self._bucket: int | None = None
        self._bucket_closed = False
        self._bucket_seen: set[str] = set()
        self._bucket_ts: datetime | None = None

    def set_ranges(self, ranges: dict[str, tuple[float, float]]) -> None:
        self.ranges = dict(ranges)

    def observe(self, sensor_type: str, value: float, ts: datetime) -> None:
        cur = self._latest.get(sensor_type)
        if cur is None or ts >= cur[1]:
            self._latest[sensor_type] = (value, ts)

    def ingest(self, sensor_type: str, value: float, ts: datetime, frame_seconds: float) -> list["Frame"]:
        """Feed one reading; returns the frames (0..2) that became complete.

        Time is cut into `frame_seconds` buckets. A bucket is closed as soon as every configured
        sensor has reported in it, or when a reading of a later bucket arrives (then missing
        sensors are forward-filled by the cleaner). Late readings only refresh "latest value".
        """
        frames: list[Frame] = []
        bucket = int(ts.timestamp() // frame_seconds)
        if self._bucket is None:
            self._bucket = bucket
        if bucket > self._bucket:
            if self._bucket_seen and not self._bucket_closed:
                f = self.close_frame(self._bucket_ts)
                if f:
                    frames.append(f)
            self._bucket, self._bucket_closed, self._bucket_seen, self._bucket_ts = bucket, False, set(), ts
        elif bucket < self._bucket:
            self.observe(sensor_type, value, ts)
            return frames

        self.observe(sensor_type, value, ts)
        self._bucket_seen.add(sensor_type)
        if self._bucket_ts is None or ts > self._bucket_ts:
            self._bucket_ts = ts
        if not self._bucket_closed and self._bucket_seen >= set(self.ranges):
            f = self.close_frame(self._bucket_ts)
            self._bucket_closed = True
            if f:
                frames.append(f)
        return frames

    def close_frame(self, ts: datetime) -> Frame | None:
        z_raw = np.full(N_SENSORS, np.nan)
        observed = np.zeros(N_SENSORS, dtype=bool)
        raw: dict[str, float] = {}
        for st, (lo, hi) in self.ranges.items():
            i = SENSOR_INDEX.get(st)
            latest = self._latest.get(st)
            if i is None or latest is None:
                continue
            value, vts = latest
            raw[st] = value
            if (ts - vts).total_seconds() <= self.stale_seconds and np.isfinite(value):
                z_raw[i] = to_z(value, lo, hi)
                observed[i] = True
        if not observed.any():
            return None
        # sensors that don't exist on this machine are "not applicable": pinned to nominal, never "missing"
        for i, st in enumerate(SENSOR_ORDER):
            if st not in self.ranges:
                z_raw[i] = 0.0
        z, spikes, missing = self.cleaner.process(z_raw)
        self.last_frame_ts = ts
        self.frames += 1
        return Frame(
            timestamp=ts, z=z, raw=raw, observed=observed,
            spikes=[SENSOR_ORDER[i] for i in np.where(spikes)[0]],
            missing=[SENSOR_ORDER[i] for i in np.where(missing)[0] if SENSOR_ORDER[i] in self.ranges],
        )
