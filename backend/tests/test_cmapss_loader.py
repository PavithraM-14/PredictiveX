"""The C-MAPSS benchmark script is verified on a tiny file in the real C-MAPSS text format
(space-separated, 26 columns). It does NOT prove anything about the real dataset's results."""
import numpy as np
import pandas as pd
import pytest

from ml.training import train_rul_cmapss as cm


def _write_fake(tmp_path, n_units=6, seed=0):
    rng = np.random.default_rng(seed)
    rows_tr, rows_te, rul = [], [], []
    for u in range(1, n_units + 1):
        life = int(rng.integers(60, 100))
        for c in range(1, life + 1):
            wear = c / life
            sens = [500 + rng.normal(0, .1)] + [rng.normal(0, .05) + k * wear for k in range(20)]  # s1 varies little but not constant
            sens[4] = 3.0  # a constant sensor that must be dropped
            rows_tr.append([u, c, 0.0, 0.0, 100.0, *sens])
        cut = int(life * 0.7)
        rul.append(life - cut)
        rows_te += [r for r in rows_tr if r[0] == u and r[1] <= cut]
    fmt = lambda rows: "\n".join(" ".join(f"{v:.4f}" if isinstance(v, float) else str(v) for v in r) for r in rows)
    (tmp_path / "train_FD001.txt").write_text(fmt(rows_tr))
    (tmp_path / "test_FD001.txt").write_text(fmt(rows_te))
    (tmp_path / "RUL_FD001.txt").write_text("\n".join(map(str, rul)))
    return tmp_path


def test_loader_prepare_and_training_run_on_cmapss_format(tmp_path):
    raw = _write_fake(tmp_path)
    train, test, rul = cm.load("FD001", raw)
    assert train.shape[1] == 26 and len(rul) == 6
    Xtr, ytr, Xte, keep = cm.prepare(train, test)
    assert "s5" not in keep and Xte.shape == (6, 4 * len(keep))
    assert ytr.max() <= cm.RUL_CLIP and ytr.min() == 0
    res = cm.main("FD001", tmp_path / "out", raw)
    assert res["test"]["n_test_engines"] == 6 and res["test"]["mae_cycles"] >= 0
    assert (tmp_path / "out" / "rul_cmapss_forest.pkl").exists()


def test_nasa_score_is_asymmetric():
    assert cm.nasa_score(np.array([10.0])) > cm.nasa_score(np.array([-10.0]))  # late is worse than early


def test_missing_dataset_gives_actionable_error(tmp_path):
    with pytest.raises(FileNotFoundError, match="C-MAPSS"):
        cm.load("FD001", tmp_path)
