"""PredictiveX demo sensor simulator (NOT part of a production deployment).

Behaves like an IoT source: it only publishes MQTT messages. Swap it for real devices that publish
the same payload to predictivex/machines/{machine_id}/sensors/{sensor_type} (or POST to
/ingest/readings) and nothing else in the system changes.
"""
import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[2]
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

try:  # pick up the repo-level .env for local runs (real environment variables win)
    from dotenv import load_dotenv

    load_dotenv(_ROOT / ".env", override=False)
except ImportError:  # pragma: no cover
    pass
