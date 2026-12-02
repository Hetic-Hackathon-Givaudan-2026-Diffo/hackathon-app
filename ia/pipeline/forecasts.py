"""Forecasts from Google Trends: phase, 12-month curve with a 6-month forecast, momentum (contract section 5).

Method: Ayoub's analyse.py (docs/data/pipeline/sources-equipe/ayoub/analyse.py, hackathon-gdelt folder), copied on 2026-12-02.
Kept as he wrote it: classify(), season(), seas_at(), the ETS fit (statsmodels ETSModel on log1p, additive
error, no trend vs damped additive trend, best AIC), 2000 bootstrap paths with seed 42, the calibration of the
band width by rolling backtests, and his test on the last 26 weeks.
Dropped: the 5-year projection and the PDF, HTML and CSV outputs.
Added for the pipeline: the decision month (cutoff), the phase mapping, the monthly curve and the momentum,
and two guards for cut histories (INFL_MAX, CEILING_FACTOR) that leave his results on the full export unchanged.
See docs/data/pipeline/previsions.md.

Run from ia/:
    ../.venv/bin/python -m pipeline.forecasts [--cutoff AAAA-MM] [--fast]
"""

from __future__ import annotations

import argparse
import math
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from statsmodels.tsa.exponential_smoothing.ets import ETSModel

from . import courbes
from .common import DATA, visible_until
from .contract import TRENDS, Curve, Forecast, Trend
from .signals import google_trends

GTRENDS_DIR = DATA / "google_trends"

# ---------------------------------------------------------------- Ayoub's settings
QS = [10, 25, 50, 75, 90]  # percentiles kept from the simulated paths
HORIZON = 26  # weeks forecast (6 months)
PATHS = 2000  # simulated paths
SEED = 42
SEASON_MIN = 0.4  # seasonality used when its strength reaches this (and the class is not buzz)
CL = {  # Ayoub's class labels, as written in analyse.py
    "montante": "Tendance montante",
    "forte": "Tendance forte, croissance qui ralentit",
    "stable": "Tendance stable",
    "declin": "Tendance installée qui s’essouffle",
    "buzz": "Buzz retombé",
}

# ---------------------------------------------------------------- Pipeline settings
PHASE_OF_CLASS = {"montante": "croissance", "forte": "maturite", "stable": "maturite", "declin": "declin",
                  "buzz": "declin"}  # fmt: skip
EMERGENCE_SHARE = 0.10  # a month "left zero" when its mean reaches 10 % of the highest monthly mean
EMERGENCE_MONTHS = 12  # ... and emergence when that first happened less than 12 months before the last month
MIN_WEEKS = 104  # two years of weeks: classify() compares the last 52 weeks with the 52 before
MIN_FIT_WEEKS = 52  # a calibration origin needs at least one year of history to fit the model
# Guards for cut histories (decision dates). Neither changes Ayoub's results on the full export (his largest
# inflation is 1.31, his highest weekly 90th percentile 154.5):
INFL_MAX = 3.0  # after a jump from zero, his band-width floor (1e-3) gives z-scores in the thousands
CEILING_FACTOR = 2.0  # a forecast never exceeds twice the highest week seen so far (the log model can explode)
CURVE_MONTHS = 12
FORECAST_MONTHS = 6


# ---------------------------------------------------------------- Ayoub's functions
# From analyse.py; only INFL_MAX and CEILING_FACTOR were added.


def classify(s):
    r4 = s.rolling(4).mean(); pk = r4.max(); cur = s[-12:].mean(); med = max(s.median(), 0.5)  # fmt: skip
    m = dict(pic=round(float(s.max() / med), 1), cur=round(float(cur), 1), cur_vs_pic=round(float(cur / pk), 2),
             yoy=round(float((s[-52:].mean() + 1) / (s[-104:-52].mean() + 1)), 2),
             yoy26=round(float((s[-26:].mean() + 1) / (s[-78:-52].mean() + 1)), 2),
             date_pic=str(r4.idxmax().date()), sem_50=int((r4 >= pk / 2).sum()))  # fmt: skip
    if m["pic"] >= 8 and m["cur_vs_pic"] < 0.3:
        c = "buzz"
    elif m["yoy"] >= 1.25:
        c = "montante"
    elif m["yoy"] >= 1.05:
        c = "forte"
    elif m["yoy"] >= 0.92:
        c = "stable"
    else:
        c = "declin"
    return c, m


def season(s):
    y = np.log1p(s); tr = y.rolling(53, center=True).mean(); det = (y - tr).dropna()  # fmt: skip
    woy = det.index.isocalendar().week.clip(upper=52).values
    prof = det.groupby(woy).median()
    prof = pd.concat([prof.iloc[-3:], prof, prof.iloc[:3]]).rolling(5, center=True).mean().iloc[3:-3]
    prof = prof - prof.mean()
    st = 1 - np.var(det.values - prof.loc[woy].values) / np.var(det.values)
    return prof, float(st)


def seas_at(prof, idx):
    return prof.loc[idx.isocalendar().week.clip(upper=52).values].values


def fit(y):
    best = None
    with warnings.catch_warnings():  # Ayoub silences all warnings (frequency inferred, convergence)
        warnings.simplefilter("ignore")
        for tr, dp in [(None, False), ("add", True)]:
            r = ETSModel(y, error="add", trend=tr, damped_trend=dp).fit(disp=False, maxiter=2000)
            if best is None or r.aic < best.aic:
                best = r
    return best


def fc6(ya, h, n=PATHS):
    r = fit(ya)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        sm = np.asarray(r.simulate(h, repetitions=n, anchor="end", random_errors="bootstrap",
                                   rng=np.random.default_rng(SEED)))  # fmt: skip
    return sm, r


def run6(s, prof, use_s, h=HORIZON):
    y = np.log1p(s); sa = seas_at(prof, s.index) if use_s else 0  # fmt: skip
    ya = pd.Series(y.values - sa, index=s.index)
    sm, r = fc6(ya, h); fidx = pd.date_range(s.index[-1] + pd.Timedelta(weeks=1), periods=h, freq="7D")  # fmt: skip
    fs = seas_at(prof, fidx) if use_s else 0
    return sm, fs, fidx, r


def calibrate(s, prof, use_s) -> float:
    """Ayoub's band inflation: rolling backtests every 6 weeks over the last 18 months, log scale."""
    zs = []
    for o in range(len(s) - 26 - 12 * 6, len(s) - 26 + 1, 6):
        if o < MIN_FIT_WEEKS:  # only reached on a short (cut) history; never with the full export
            continue
        sub = s.iloc[:o]; sm, fs, fidx, _ = run6(sub, prof, use_s)  # fmt: skip
        med = np.median(sm, axis=1); lo, hi = np.percentile(sm, [10, 90], axis=1)  # fmt: skip
        act = np.log1p(s.iloc[o : o + 26].values) - fs
        hw = np.maximum((hi - lo) / 2, 1e-3); zs += list(np.abs(act - med) / hw)  # fmt: skip
    return min(INFL_MAX, max(1.0, float(np.quantile(zs, 0.8)))) if zs else 1.0


def quantiles(s, prof, use_s, infl):
    """Weekly percentiles QS of the 26-week forecast after s, band widened by infl (Ayoub's final 6 months).

    Values are clipped to [0, CEILING_FACTOR x the highest week of s] (Ayoub clips at 0 only).
    """
    sm, fs, fidx, r = run6(s, prof, use_s)
    med = np.median(sm, axis=1); sm2 = med[:, None] + (sm - med[:, None]) * infl  # fmt: skip
    with np.errstate(over="ignore"):  # an exploding path gives inf, clipped just below
        q = np.clip(np.expm1(np.percentile(sm2, QS, axis=1) + fs), 0, CEILING_FACTOR * max(float(s.max()), 1.0))
    return q, fidx, r


def backtest(s, prof, use_s, infl) -> dict:
    """Ayoub's test: hide the last 26 weeks, forecast them, measure the error and the 80 % band coverage."""
    bq, fidx, _ = quantiles(s.iloc[:-26], prof, use_s, infl)
    act = s.values[-26:]
    return {"mae": round(float(np.mean(np.abs(bq[2] - act))), 1),
            "coverage80": round(float(np.mean((act >= bq[0]) & (act <= bq[4]))), 2)}  # fmt: skip


# ---------------------------------------------------------------- Pipeline additions


def load_weekly(trend: Trend, cutoff: str | None = None, data_dir: Path | None = None) -> pd.Series | None:
    """Weekly values (0-100) up to the decision month, partial weeks dropped (as Ayoub reads them).

    A week counts in the month of its first day (as in Valentin's code and the export's own labels).
    """
    path = Path(data_dir or GTRENDS_DIR) / trend.gtrends_file
    if not path.exists():
        return None
    df = pd.read_csv(path, sep=";", encoding="utf-8-sig")
    df = df[df.partiel.astype(str) != "True"]
    s = df.set_index(pd.to_datetime(df.semaine))["valeur"].astype(float).sort_index()
    return s[s.index.strftime("%Y-%m") <= visible_until(cutoff)]


def monthly(s: pd.Series) -> pd.Series:
    """Monthly means of the weekly values, indexed by 'AAAA-MM'."""
    return s.groupby(s.index.strftime("%Y-%m")).mean()


def _months_between(a: str, b: str) -> int:
    return (int(b[:4]) - int(a[:4])) * 12 + int(b[5:7]) - int(a[5:7])


def _next_months(last: str, n: int) -> list[str]:
    p = pd.Period(last, freq="M")
    return [str(p + i) for i in range(1, n + 1)]


def emergence(s: pd.Series, trend: Trend, cutoff: str | None, data_dir: Path | None) -> str | None:
    """Why the phase is "emergence" ("sortie_de_zero" or "eclair"), or None.

    sortie_de_zero: the first month whose mean reaches EMERGENCE_SHARE of the highest monthly mean is less than
    EMERGENCE_MONTHS months before the last visible month.
    eclair: Valentin's decision tree (courbes.verdict) ends on his "eclair" rule for the same visible months.
    """
    mo = monthly(s)
    last = mo.index[-1]
    top = float(mo.max())
    if top > 0:
        first = mo.index[mo >= EMERGENCE_SHARE * top][0]
        if _months_between(first, last) < EMERGENCE_MONTHS:
            return "sortie_de_zero"
    try:
        loaded = google_trends.load_monthly(trend, cutoff, data_dir)
        if loaded is not None and courbes.verdict(loaded[0]["valeur"])[1] == "eclair":
            return "eclair"
    except (ValueError, UnicodeDecodeError, np.linalg.LinAlgError):
        pass
    return None


def momentum_of(growth_yoy: float) -> float:
    """Momentum in [-1, 1]: log2 of the yearly growth, bounded (x2 in a year = +1, halved = -1, flat = 0)."""
    if not growth_yoy or growth_yoy <= 0 or math.isnan(growth_yoy):
        return 0.0
    return round(float(np.clip(math.log(growth_yoy) / math.log(2), -1, 1)), 3)


def build_curve(s: pd.Series, q: np.ndarray, fidx: pd.DatetimeIndex) -> Curve:
    """12 measured months, then 6 forecast months from the weekly quantiles.

    Approximation: a forecast month is the mean of the weekly median (and of the weekly 10th and 90th
    percentiles) of the weeks that start in that month. The mean of weekly percentiles is wider than the
    percentile of the monthly mean, so the monthly band errs on the wide side.
    """
    mo = monthly(s)
    last = mo.index[-1]
    months = [str(pd.Period(last, freq="M") - i) for i in range(CURVE_MONTHS - 1, -1, -1)]
    measured = mo.reindex(months).interpolate(limit_direction="both").fillna(0.0)
    weeks = pd.DataFrame({"low": q[0], "mid": q[2], "high": q[4]}, index=fidx.strftime("%Y-%m"))
    by_month = weeks.groupby(level=0).mean()
    ahead = _next_months(last, FORECAST_MONTHS)
    by_month = by_month.reindex(ahead).ffill()  # a 26-week horizon always reaches the 6th month (3 weeks or more)
    return Curve(
        months=months,
        measured=[round(float(v), 1) for v in measured.values],
        forecast=[round(float(v), 1) for v in by_month["mid"].values],
        low=[round(float(v), 1) for v in by_month["low"].values],
        high=[round(float(v), 1) for v in by_month["high"].values],
    )


def analyse(s: pd.Series, fast: bool = False) -> dict:
    """Ayoub's full 6-month analysis of one weekly series (no 5-year projection)."""
    c, m = classify(s)
    prof, st = season(s)
    use_s = st >= SEASON_MIN and c != "buzz"
    infl = 1.0 if fast else calibrate(s, prof, use_s)
    bt = backtest(s, prof, use_s, infl)
    q, fidx, r = quantiles(s, prof, use_s, infl)
    return {"classe": c, "m": m, "saison": use_s, "saison_force": round(st, 2), "infl": round(infl, 2), "bt": bt,
            "q": q, "fidx": fidx,
            "modele6": "tendance amortie" if r.model.trend else "niveau sans tendance"}  # fmt: skip


def forecast_for(trend: Trend, cutoff: str | None = None, fast: bool = False, data_dir: Path | None = None) -> Forecast:
    s = load_weekly(trend, cutoff, data_dir)
    no_test = {"mae": None, "coverage80": None}
    if s is None or s.empty:
        return Forecast(trend.id, "emergence", "Pas de données Google Trends", None, 0.0, 1.0, no_test, cutoff)
    if len(s) < MIN_WEEKS:
        label = "Historique trop court pour une prévision"
        return Forecast(trend.id, "emergence", label, None, 0.0, 1.0, no_test, cutoff)
    if float(s.max()) == 0:  # never left zero: nothing to classify or extend (Ayoub's ratios divide by 0)
        return Forecast(trend.id, "emergence", "Aucune recherche mesurable", None, 0.0, 1.0, no_test, cutoff)
    a = analyse(s, fast)
    phase = "emergence" if emergence(s, trend, cutoff, data_dir) else PHASE_OF_CLASS[a["classe"]]
    growth = float(a["m"]["yoy"])
    return Forecast(
        trend=trend.id,
        phase=phase,
        label=CL[a["classe"]],
        curve=build_curve(s, a["q"], a["fidx"]),
        momentum=momentum_of(growth),
        growth_yoy=growth,
        backtest=a["bt"],
        cutoff=cutoff,
    )


def compute_forecasts(trends: list[Trend], cutoff: str | None = None, fast: bool = False,
                      data_dir: Path | None = None) -> dict[str, Forecast]:  # fmt: skip
    """One Forecast per trend id (contract section 5).

    fast=True skips the calibration of the band width (inflation 1.0): for replays at many dates.
    data_dir: another folder of exports (tests). Deterministic: fixed seed, no cache.
    """
    return {t.id: forecast_for(t, cutoff, fast, data_dir) for t in trends}


# ---------------------------------------------------------------- Command line


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Google Trends forecasts (Ayoub's method).")
    parser.add_argument("--cutoff", help="decision month AAAA-MM (default: the last complete month)")
    parser.add_argument("--fast", action="store_true", help="skip the calibration of the band width")
    args = parser.parse_args(argv)
    for tid, f in compute_forecasts(TRENDS, args.cutoff, args.fast).items():
        c = f.curve
        print(f"{tid:<15}{f.phase:<11}{f.label:<42} momentum {f.momentum:+.2f}  growth {f.growth_yoy:.2f}  "
              f"mae {f.backtest.get('mae')}  cov80 {f.backtest.get('coverage80')}")  # fmt: skip
        if c:
            print(f"    {c.months[0]}..{c.months[-1]} measured {c.measured}")
            print(f"    next 6: {c.forecast}  low {c.low}  high {c.high}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
