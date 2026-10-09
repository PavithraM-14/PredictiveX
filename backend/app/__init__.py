"""PredictiveX backend package."""
import sys
from pathlib import Path

# The repository root holds the shared `ml` package (preprocessing, models, training).
# Make it importable no matter whether we run from ./backend, the repo root or Docker.
REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
