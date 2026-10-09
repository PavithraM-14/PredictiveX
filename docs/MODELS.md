# Models, data and evaluation

## 1. Data and its honest limits

**Training/evaluation data is synthetic.** `ml/data_generation/degradation.py` is a stateful machine-signal generator used
by *both* the demo simulator and the training pipeline. It models normal operation (baseline + AR(1) load cycle coupled
into current/temperature + sensor noise), gradual degradation (a health index `h` rising along an accelerating curve),
sudden faults (`h` jumps to 0.55–0.75 and races to failure), three fault signatures (bearing wear → vibration/temperature,
overheating → temperature/current, pressure instability → pressure drift + oscillation) and isolated sensor glitches.

Consequences you must keep in mind:

* Metrics below are measured on **held-out simulated machines** (different seeds), so they show the pipeline works and
  generalises across simulated machines — **not** how it performs on real equipment.
* The demo simulator can only produce behaviours the models were trained on, so the demo will look good by construction.
* For production, retrain on real run-to-failure / maintenance-labelled data (the training scripts take any data that
  can be turned into the same z-space frames), and re-validate.

**Public dataset.** `ml/training/train_rul_cmapss.py` implements the same RUL method on NASA C-MAPSS (windowed features →
regressor, piece-wise linear target capped at 125, MAE/RMSE + NASA score on the official test set). It is verified on a
format-compatible fixture, but the real dataset was **not downloaded or run** here; its model would not be used by the
live pipeline (21 turbofan sensors ≠ the six industrial sensors). Place `train_FD001.txt`, `test_FD001.txt`,
`RUL_FD001.txt` in `data/raw/CMAPSS/` and run `python -m ml.training.train_rul_cmapss --subset FD001`.

Splits (`ml/data_generation/dataset.py`): train 310 machines (60 healthy, 200 gradual, 50 sudden), validation 65, test 95,
disjoint seeds. Generated data is deterministic and cached nowhere (regenerated in seconds).

## 2. Preprocessing (`ml/preprocessing`, shared by training and production)

| Step | Implementation |
|---|---|
| Timestamp processing | readings are cut into fixed `FRAME_SECONDS` buckets on payload timestamps; a frame closes when every sensor reported or the next bucket starts |
| Scaling | `z = (value − centre) / half_range` from the sensor's configured normal range; z ∈ [−1, 1] ⇔ normal. Makes the models independent of unit / machine type |
| Missing values | forward-fill up to 5 frames, then nominal (0); absent sensors on a machine are pinned to nominal and never counted as missing |
| Outliers | single-frame spikes (|z − median(last 5)| > max(1.5, 8·MAD)) replaced by the median; a deviation persisting 2 frames is accepted as real; clip at ±8 |
| Rolling statistics | over 10 frames: moving average, standard deviation, rate of change (least-squares slope per frame) |
| Windows | last 30 cleaned frames (edge-padded when shorter) for the RUL models |

Training and inference call identical code (`StreamCleaner`, `anomaly_features`, `rul_features`); a unit test asserts
streaming features equal batch features.

## 3. Anomaly detection

Isolation Forest (200 trees) on 24 features (4 per sensor: value, rolling mean, rolling std, rate). **Novelty detection:
trained on healthy frames only** (51 856 frames). Score calibration from the validation split — nothing hardcoded:

* `anomaly_score = clip((raw − p50_healthy) / (p95_faulty − p50_healthy), 0, 1)`
* `is_anomaly` if raw ≥ 99th percentile of healthy validation frames (≈1 % false alarms by construction)
* severity WARNING / HIGH / CRITICAL = equal thirds of the span between that threshold and the faulty level

Evaluation label: a frame is "anomalous" once the simulated health index ≥ 0.25. Result on 95 held-out machines
(31 629 frames): precision 0.815, recall 0.993, F1 0.896; confusion matrix TN 20 922 / FP 1 965 / FN 59 / TP 8 683; 1.4 % of
healthy frames flagged; detection rate 97 % for health 0.25–0.4 and 100 % beyond. (Many "false positives" are frames just
below the label threshold that already deviate from healthy behaviour.)

## 4. Remaining useful life

RUL target = frames until failure, capped at 200 frames (healthy phase = cap; the API marks capped values as "≥ horizon").
Converted to hours with `HOURS_PER_FRAME` at inference. Common interface `ml/rul_prediction/base.py`.

| Model | Notes | Test MAE / RMSE (frames) |
|---|---|---|
| Random forest on 30 window features (default) | fast, CPU-only, uncertainty band from tree spread (10–90 %), confidence = 1 − band/cap | 11.9 / 20.9 (near-failure MAE 11.2) |
| GRU(48)+Dense (optional, `--gru`, `RUL_BACKEND=gru`) | Keras, Huber loss, Monte-Carlo-dropout band | 10.4 / 21.3 (near-failure MAE 11.4) |
| Baseline: always predict the cap | | 43.4 / — |

The GRU is only marginally better on MAE and needs TensorFlow (~600 MB), hence the random forest is the default.
Live RUL is the median of the last 3 predictions.

## 5. Explainability (SHAP)

`shap.TreeExplainer` on the Isolation Forest attributes the anomaly score to the 24 features. SHAP values are in
path-length units (shorter = more anomalous) so the sign is flipped; the four features of each sensor are summed and
the positive (anomaly-driving) sensor contributions are normalised to shares that sum to 1. The UI bars show these shares
(`contribution`) together with the raw SHAP value, the dominant feature, the observed value and deviation. SHAP is computed
only when the machine is anomalous or above LOW risk (~12 ms per evaluation). The RUL model is not explained by SHAP; the RUL
appears next to the factors as a separate model output.

## 6. Risk engine (`backend/app/services/risk.py`) and recommendations

```
anomaly_risk   = smoothed anomaly score
rul_risk       = 1 − RUL / horizon (100 h)          × (0.6 + 0.4·confidence)
deviation_risk = clip((max|z| − 1)/2, 0, 1)
risk_score     = weighted mean (0.50 / 0.35 / 0.15, admin-editable)
level          = LOW < 0.30 ≤ MEDIUM < 0.55 ≤ HIGH < 0.80 ≤ CRITICAL   (admin-editable)
override       = RUL ≤ 72 h ⇒ ≥ HIGH, RUL ≤ 24 h ⇒ CRITICAL — only when corroborated (anomaly flag or a sensor outside its range)
```

These weights/thresholds are a decision layer chosen by design, **not learned**; tune them on your plant. Recommendations
(`services/recommendation.py`) are explicit rules keyed by (sensor, state: high/low/unstable) and the risk level, e.g.
vibration high → "Inspect bearings and shaft alignment…", temperature high → "Inspect the cooling system…", pressure →
"Inspect pressure regulation and the pump system…"; urgency wording and the predicted RUL depend on the level.

## 7. Alerts

Types: `anomaly_detected`, `high_risk`, `critical_rul`, `abnormal_<sensor>` (outside range or unstable for N consecutive frames).
De-duplication: an alert of the same (machine, type, sensor) is not repeated while an equal-or-higher-severity one is open;
higher severity escalates immediately; after acknowledgement a cooldown applies. Predictions are stored at most every 10 s per
machine (immediately on any level change or alert) to keep the database small; retention purges old readings/predictions.

## 8. Reproduce

```bash
python -m ml.training.train_anomaly_model      # ≈30 s
python -m ml.training.train_rul_model --gru    # RF ≈35 s, GRU ≈3 min on CPU
```
Metrics are written to `models/metrics.json` and shown under **Settings → Model analytics**; the page shows nothing until they exist.
