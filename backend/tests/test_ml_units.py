import numpy as np
import pytest

from app.config import get_settings
from app.schemas.config import AlertConfig, RiskConfig
from app.services.alerts import AlertEngine, Candidate, sensor_severity
from app.services.recommendation import recommend, sensor_state
from app.services.risk import assess
from ml.config import ANOMALY_MODEL_FILE, RUL_CAP_FRAMES, RUL_MODEL_FILE, SENSOR_INDEX
from ml.data_generation.dataset import label_run
from ml.data_generation.degradation import generate_run
from ml.preprocessing.cleaning import StreamCleaner, clean_sequence, from_z, to_z
from ml.preprocessing.features import (anomaly_features, anomaly_features_last, make_window, rul_features,
                                       rul_features_last)

MODELS = get_settings().models_path
have_models = (MODELS / ANOMALY_MODEL_FILE).exists() and (MODELS / RUL_MODEL_FILE).exists()


# ------------------------------------------------------------------ preprocessing
def test_scaling_roundtrip_and_normal_range_semantics():
    assert to_z(60, 40, 80) == 0 and to_z(80, 40, 80) == 1 and to_z(40, 40, 80) == -1
    assert from_z(to_z(0.42, 0.1, 0.5), 0.1, 0.5) == pytest.approx(0.42)


def test_cleaner_removes_isolated_spike_but_accepts_persistent_shift():
    c = StreamCleaner()
    for _ in range(8):
        c.process(np.full(6, 0.05))
    z, spikes, _ = c.process(np.array([0.05, 5.0, 0.05, 0.05, 0.05, 0.05]))  # single glitch
    assert spikes[1] and abs(z[1] - 0.05) < 1e-9
    z, spikes, _ = c.process(np.array([0.05, 5.0, 0.05, 0.05, 0.05, 0.05]))  # persists -> real
    assert not spikes[1] and z[1] == 5.0


def test_cleaner_forward_fills_missing_values():
    c = StreamCleaner()
    for _ in range(5):
        c.process(np.array([0.2, 0.1, 0.0, 0.0, 0.0, 0.0]))
    z, _, missing = c.process(np.array([np.nan, 0.1, 0.0, 0.0, 0.0, 0.0]))
    assert missing[0] and z[0] == pytest.approx(0.2)


def test_streaming_features_equal_batch_features():
    z = clean_sequence(generate_run(np.random.default_rng(3), "degrading", healthy_frames=40, life_frames=80).z)
    fa, fr = anomaly_features(z), rul_features(z)
    for t in (2, 9, 25, 70):
        assert np.allclose(fa[t], anomaly_features_last(z[: t + 1]))
        assert np.allclose(fr[t], rul_features_last(z[: t + 1]))
    assert make_window(z[:5]).shape == (30, 6)


def test_run_labels_are_consistent():
    r = label_run(generate_run(np.random.default_rng(4), "degrading", healthy_frames=50, life_frames=100))
    assert r.rul[0] == RUL_CAP_FRAMES and r.rul[r.failure_index] == 0
    assert np.all(np.diff(r.rul[r.run.onset:]) <= 0)  # RUL never increases during degradation


# ------------------------------------------------------------------ models (trained artefacts)
@pytest.mark.skipif(not have_models, reason="models not trained")
def test_anomaly_model_separates_healthy_from_faulty():
    from ml.anomaly_detection.model import AnomalyDetector

    det = AnomalyDetector.load(MODELS / ANOMALY_MODEL_FILE)
    healthy = label_run(generate_run(np.random.default_rng(21), "healthy"))
    faulty = label_run(generate_run(np.random.default_rng(22), "degrading", healthy_frames=40, life_frames=120))
    h = det.predict_batch(anomaly_features(healthy.z)[15:])
    f = det.predict_batch(anomaly_features(faulty.z)[-25:])
    assert np.mean([r.is_anomaly for r in h]) < 0.08          # few false alarms
    assert np.mean([r.is_anomaly for r in f]) > 0.9           # end-of-life is detected
    assert np.mean([r.anomaly_score for r in f]) > np.mean([r.anomaly_score for r in h]) + 0.4
    r = f[-1]
    assert set(vars(r)) == {"anomaly_score", "raw_score", "is_anomaly", "severity"} and r.severity in ("HIGH", "CRITICAL")


@pytest.mark.skipif(not have_models, reason="models not trained")
def test_rul_model_predicts_shrinking_rul():
    from ml.rul_prediction.forest import ForestRULModel

    m = ForestRULModel.load(MODELS / RUL_MODEL_FILE)
    run = label_run(generate_run(np.random.default_rng(31), "degrading", healthy_frames=60, life_frames=150))
    early = m.predict_window(make_window(run.z[: 50]))
    late = m.predict_window(make_window(run.z[: run.failure_index - 5]))
    assert early.at_cap or early.rul_frames > 120
    assert late.rul_frames < 40 and 0.0 <= late.confidence <= 1.0 and late.low_frames <= late.rul_frames <= late.high_frames


@pytest.mark.skipif(not have_models, reason="models not trained")
def test_shap_explainer_points_at_the_faulty_sensor():
    from ml.anomaly_detection.model import AnomalyDetector
    from ml.explainability.shap_explainer import AnomalyExplainer

    det = AnomalyDetector.load(MODELS / ANOMALY_MODEL_FILE)
    ex = AnomalyExplainer(det)
    run = label_run(generate_run(np.random.default_rng(41), "degrading", healthy_frames=40, life_frames=100))
    run.run.fault_type  # simulated fault type is known but never given to the model
    factors = ex.explain(anomaly_features(run.z)[run.failure_index - 3])
    assert factors and abs(sum(f.contribution for f in factors) - 1.0) < 0.35
    assert all(f.contribution >= factors[-1].contribution for f in factors)
    profile_top = {"bearing": {"vibration", "temperature"}, "overheat": {"temperature", "current", "vibration"},
                   "pressure": {"pressure", "vibration"}}[run.run.fault_type]
    assert factors[0].sensor_type in profile_top


# ------------------------------------------------------------------ decision layers
def _z(**kw):
    z = np.zeros(6)
    for k, v in kw.items():
        z[SENSOR_INDEX[k]] = v
    return z


def test_risk_engine_levels_and_overrides():
    cfg, mask = RiskConfig(), np.ones(6, bool)
    low = assess(0.02, 99.0, 0.9, True, _z(), mask, 100.0, cfg)
    assert low.level == "LOW" and low.risk_score < 0.1
    crit = assess(0.9, 10.0, 0.8, False, _z(vibration=3.5), mask, 100.0, cfg)
    assert crit.level == "CRITICAL" and crit.risk_score >= cfg.critical_threshold
    # short RUL forces a minimum level when corroborated ...
    forced = assess(0.3, 20.0, 0.9, False, _z(vibration=1.4), mask, 100.0, cfg, anomaly_flag=True)
    assert forced.level == "CRITICAL" and forced.reasons
    # ... but not when nothing else supports it
    lone = assess(0.05, 20.0, 0.9, False, _z(), mask, 100.0, cfg, anomaly_flag=False)
    assert lone.level != "CRITICAL"
    # a capped RUL is "healthy horizon", never an override
    assert assess(0.0, 5.0, 0.9, True, _z(vibration=2), mask, 100.0, cfg).reasons == []
    # monotonic in the anomaly score
    a = [assess(s, 60.0, 0.8, False, _z(), mask, 100.0, cfg).risk_score for s in (0.0, 0.4, 0.8)]
    assert a == sorted(a)


def test_recommendations_are_rule_based_and_level_aware():
    vib = [{"sensor_type": "vibration", "state": "high"}]
    assert recommend("LOW", vib, 90, True).text.startswith("Normal monitoring")
    med = recommend("MEDIUM", vib, 80, False)
    high = recommend("HIGH", vib + [{"sensor_type": "temperature", "state": "high"}], 48.0, False)
    crit = recommend("CRITICAL", [{"sensor_type": "pressure", "state": "unstable"}], 10.0, False)
    assert "bearing" in med.text.lower() and med.text.startswith("Schedule an inspection")
    assert "cooling" in high.text.lower() and "~48 h" in high.text
    assert crit.text.startswith("Immediate maintenance") and "pressure regulation" in crit.text and crit.action_type == "repair"
    assert recommend("HIGH", vib, 48.0, False) == recommend("HIGH", vib, 48.0, False)  # deterministic
    assert sensor_state(-1.2, "value") == "low" and sensor_state(2.0, "roll_std") == "unstable"


def test_alert_severity_thresholds_and_dedup_engine():
    cfg = AlertConfig()
    assert sensor_severity(1.0, cfg) is None and sensor_severity(1.6, cfg) == "MEDIUM"
    assert sensor_severity(2.6, cfg) == "HIGH" and sensor_severity(4.0, cfg) == "CRITICAL"

    eng = AlertEngine()
    c = Candidate("high_risk", "HIGH", "m", "r")
    assert eng.quick_filter(1, [c]) == [c]
    eng._suppress[(1, "high_risk", None)] = (2, 1e18)  # an open HIGH alert exists
    assert eng.quick_filter(1, [c]) == []              # same severity: suppressed
    assert eng.quick_filter(1, [Candidate("high_risk", "CRITICAL", "m", "r")])  # escalation passes
