#!/bin/sh
# Waits for the database, trains the models on first start (if none exist), then runs the command.
set -e

echo "[entrypoint] waiting for the database..."
python - <<'PY'
import sys, time
from sqlalchemy import create_engine, text
from app.config import get_settings

url = get_settings().database_url
for attempt in range(1, 61):
    try:
        with create_engine(url).connect() as c:
            c.execute(text("SELECT 1"))
        print("[entrypoint] database reachable")
        break
    except Exception as exc:  # noqa: BLE001
        print(f"[entrypoint] database not ready ({attempt}/60): {type(exc).__name__}")
        time.sleep(2)
else:
    sys.exit("database never became reachable")
PY

MODELS="${MODELS_DIR:-/app/models}"
if [ "${SKIP_TRAINING:-0}" != "1" ] && [ ! -f "$MODELS/anomaly_model.pkl" ]; then
  echo "[entrypoint] no trained models in $MODELS - training (about 1-2 minutes, one-off)..."
  (cd /app && python -m ml.training.train_anomaly_model --models-dir "$MODELS" && python -m ml.training.train_rul_model --models-dir "$MODELS")
fi

exec "$@"
