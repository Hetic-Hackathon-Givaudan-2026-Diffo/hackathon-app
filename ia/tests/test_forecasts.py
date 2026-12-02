"""Tests of the forecasts, written from docs/data/pipeline/contrat.md (section 5) and Ayoub's published outputs.

Run from ia/: ../.venv/bin/python -m pytest tests/test_forecasts.py
"""

from __future__ import annotations

import csv
import json
import math
import re
from dataclasses import replace

import pandas as pd
import pytest

from pipeline.common import DATA, ROOT
from pipeline.contract import REFERENCE_MONTH, TRENDS, Forecast, to_dict
from pipeline.forecasts import compute_forecasts

PHASES = {"emergence", "croissance", "maturite", "declin"}
# Contract section 5: Ayoub's class (by its French label) -> phase, unless emergence overrides it
PHASE_OF_LABEL = {
    "Tendance montante": "croissance",
    "Tendance forte, croissance qui ralentit": "maturite",
    "Tendance stable": "maturite",
    "Tendance installée qui s’essouffle": "declin",
    "Buzz retombé": "declin",
}
CUTOFFS = ["2023-12", "2024-06", "2024-12", "2025-06", "2025-12"]


@pytest.fixture(scope="module")
def forecasts() -> dict[str, Forecast]:
    return compute_forecasts(TRENDS)


@pytest.fixture(scope="module")
def replays() -> dict[str, dict[str, Forecast]]:
    return {c: compute_forecasts(TRENDS, c, fast=True) for c in CUTOFFS}


def check_forecast(f: Forecast, cutoff: str | None) -> None:
    assert f.phase in PHASES
    assert isinstance(f.label, str) and f.label
    if f.phase != "emergence" and f.label in PHASE_OF_LABEL:
        assert f.phase == PHASE_OF_LABEL[f.label]
    assert -1.0 <= f.momentum <= 1.0
    assert f.growth_yoy > 0
    assert f.cutoff == cutoff
    assert set(f.backtest) == {"mae", "coverage80"}
    if f.backtest["mae"] is not None:
        assert f.backtest["mae"] >= 0 and 0.0 <= f.backtest["coverage80"] <= 1.0
    json.dumps(to_dict(f), allow_nan=False)  # JSON-ready, no infinity
    c = f.curve
    if c is None:
        return
    assert len(c.months) == 12 and len(c.measured) == 12
    assert all(re.fullmatch(r"\d{4}-\d{2}", m) for m in c.months)
    periods = [pd.Period(m, freq="M") for m in c.months]
    assert all(b.ordinal - a.ordinal == 1 for a, b in zip(periods, periods[1:])), "12 consecutive months"
    assert c.months[-1] <= (cutoff or REFERENCE_MONTH)
    assert all(0 <= v <= 100 for v in c.measured)
    assert len(c.forecast) == len(c.low) == len(c.high) == 6
    for lo, mid, hi in zip(c.low, c.forecast, c.high):
        assert all(math.isfinite(x) and x >= 0 for x in (lo, mid, hi))
        assert lo <= mid <= hi


def test_one_forecast_per_trend(forecasts):
    assert set(forecasts) == {t.id for t in TRENDS}
    assert all(f.trend == tid for tid, f in forecasts.items())


def test_forecast_fields_follow_the_contract(forecasts, replays):
    for f in forecasts.values():
        check_forecast(f, None)
        assert f.curve is not None and f.curve.months[-1] == REFERENCE_MONTH
    for cutoff, fs in replays.items():
        assert set(fs) == {t.id for t in TRENDS}
        for f in fs.values():
            check_forecast(f, cutoff)


def test_curve_is_the_last_twelve_months_then_six(forecasts):
    c = forecasts["matcha"].curve
    assert c.months[0] == str(pd.Period(REFERENCE_MONTH, freq="M") - 11)


def test_a_trend_without_data_still_has_a_forecast():
    missing = replace(TRENDS[0], id="introuvable", gtrends_file="introuvable.csv")
    f = compute_forecasts([missing], fast=True)["introuvable"]
    check_forecast(f, None)


def test_cutoff_reads_nothing_after_the_decision_month(tmp_path):
    """Change every week after the cutoff in a copy of the exports: the forecasts must not move."""
    cutoff = "2024-12"
    for f in (DATA / "google_trends").glob("*.csv"):
        lines = f.read_text(encoding="utf-8-sig").splitlines()
        out = [lines[0]]
        for line in lines[1:]:
            week, value, partial = line.split(";")
            if week[:7] > cutoff:
                value = str(100 - int(value))
            out.append(";".join([week, value, partial]))
        (tmp_path / f.name).write_text("\n".join(out) + "\n", encoding="utf-8")
    original = compute_forecasts(TRENDS, cutoff, fast=True)
    changed = compute_forecasts(TRENDS, cutoff, fast=True, data_dir=tmp_path)
    assert {k: to_dict(v) for k, v in changed.items()} == {k: to_dict(v) for k, v in original.items()}


def test_results_are_deterministic(forecasts):
    again = compute_forecasts(TRENDS)
    assert {k: to_dict(v) for k, v in again.items()} == {k: to_dict(v) for k, v in forecasts.items()}


def test_classes_match_ayoubs_outputs(forecasts):
    """Regression check: same classes and same test figures as Ayoub's classement_sortie.csv."""
    path = ROOT / "docs" / "data" / "pipeline" / "sources-equipe" / "ayoub" / "classement_sortie.csv"
    names = {"Matcha": "matcha", "Hojicha": "hojicha", "Hot honey (miel pimenté)": "hot_honey",
             "Smash burger": "smash_burger", "Yuzu": "yuzu", "Prime (boisson)": "prime_drink",
             "Grimace shake": "grimace_shake", "Crookie": "crookie", "Lunchly": "lunchly",
             "Chamoy pickle": "chamoy_pickle"}  # fmt: skip
    with open(path, encoding="utf-8-sig") as fh:
        rows = {names[r["produit"]]: r for r in csv.DictReader(fh, delimiter=";")}
    assert set(rows) == set(forecasts)
    for tid, r in rows.items():
        f = forecasts[tid]
        assert f.label == r["classement"]
        assert f.backtest["mae"] == pytest.approx(float(r["erreur_test"]))
        assert f.backtest["coverage80"] == pytest.approx(float(r["couverture80_test"]))
        assert round((f.growth_yoy - 1) * 100) == int(r["evol_1an_pct"])
