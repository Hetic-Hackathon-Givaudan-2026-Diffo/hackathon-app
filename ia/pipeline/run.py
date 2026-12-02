"""Run the whole pipeline end to end (docs/data/pipeline/contrat.md).

    cd ia && ../.venv/bin/python -m pipeline.run [--sans-reseau] [--vers-ecran] [--date-decision AAAA-MM]

Steps: 1 signals (six sources) -> 2 forecasts (phase, curve) -> 3 cross (trend verdicts) -> 4 opportunities
(products, local model) -> 5 export (JSON in the screen's types). Every network answer and every model answer is
cached on disk (cache/): a rerun is fast and gives the same result.
"""

from __future__ import annotations

import argparse
import importlib
import sys
import time

from .common import OUTPUTS, write_json
from .contract import TRENDS, to_dict

SIGNAL_MODULES = [
    "pipeline.signals.google_trends",
    "pipeline.signals.gdelt_curve",
    "pipeline.signals.youtube_curve",
    "pipeline.signals.youtube_comments",
    "pipeline.signals.gdelt_content",  # the only online step
]


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def collect_signals(cutoff: str | None, offline: bool, content_from_cache: bool = False) -> tuple[list, dict]:
    signals, stats = [], {}
    for name in SIGNAL_MODULES:
        online_step = name.endswith("gdelt_content")
        if offline and online_step and not content_from_cache:
            log(f"{name} : ignoré (--sans-reseau)")
            continue
        t0 = time.time()
        mod = importlib.import_module(name)
        if online_step and content_from_cache:
            got = mod.compute_signals(TRENDS, cutoff=cutoff, offline=True)  # only what is already read and judged
        else:
            got = mod.compute_signals(TRENDS, cutoff=cutoff)
        signals += got
        log(f"{name} : {len(got)} signaux en {time.time() - t0:.0f} s")
        if hasattr(mod, "run_stats"):
            try:
                stats[name.rsplit(".", 1)[1]] = mod.run_stats()
            except Exception as e:  # statistics are a bonus for the screen, never a reason to stop
                log(f"  statistiques indisponibles : {e}")
    return signals, stats


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Pipeline G18 de bout en bout")
    p.add_argument("--sans-reseau", action="store_true", help="sans l'étape en ligne (contenu des articles GDELT)")
    p.add_argument("--contenu-en-cache", action="store_true",
                   help="contenu GDELT : seulement les articles déjà lus et jugés (aucun appel réseau)")
    p.add_argument("--jusqua-croisement", action="store_true", help="s'arrête après le croisement (sans produits)")
    p.add_argument("--vers-ecran", action="store_true", help="copie aussi les JSON dans l'écran (web/src/donnees/pipeline/)")
    p.add_argument("--date-decision", help="AAAA-MM : calcule comme à cette date (rejeu ; sans produits)")
    args = p.parse_args(argv)
    cutoff = args.date_decision

    log("1/5 signaux")
    signals, stats = collect_signals(cutoff, args.sans_reseau or args.contenu_en_cache, args.contenu_en_cache)

    log("2/5 prévisions (phase, courbe)")
    forecasts = importlib.import_module("pipeline.forecasts").compute_forecasts(TRENDS, cutoff=cutoff, fast=bool(cutoff))

    log("3/5 croisement")
    cross = importlib.import_module("pipeline.cross")
    verdicts = cross.cross(signals, forecasts, TRENDS)
    out = OUTPUTS / ("cross" if not cutoff else f"rejeu/{cutoff}")
    write_json(out / "verdicts.json", verdicts)
    write_json(out / "signals.json", signals)
    for v in verdicts:
        log(f"  {v.name:<14} {v.verdict:<11} score {v.score:+.2f}  confiance {v.confidence:.2f}  phase {v.phase}")
    if cutoff or args.jusqua_croisement:
        log(f"verdicts écrits dans {out}")
        return 0

    log("4/5 opportunités (modèle local)")
    try:
        opp = importlib.import_module("pipeline.opportunities")
    except ModuleNotFoundError:
        log("pipeline 2 absent (paquet du pipeline 1 seul) : arrêt après le croisement")
        return 0
    local_ai = importlib.import_module("pipeline.local_ai")
    model_up = local_ai.is_up()
    if not model_up:
        log(f"  modèle {local_ai.MODEL} éteint : seuls les produits déjà figés en cache seront repris, les autres en repli")
    t0 = time.time()
    products = opp.run_opportunities(verdicts)
    write_json(OUTPUTS / "opportunities" / "products.json", products)
    write_json(OUTPUTS / "opportunities" / "run_info.json", {  # same keys as `python -m pipeline.opportunities`
        "verdicts_from": "pipeline", "model": local_ai.MODEL, "model_up": model_up,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"), "seconds": round(time.time() - t0, 1),
        "products": len(products), "fallbacks": sum(p.idea.fallback for p in products),
        "per_trend": {v.trend: sum(p.idea.trend == v.trend for p in products) for v in verdicts},
    })  # fmt: skip
    for s in products:
        log(f"  {s.score:>3}  {s.idea.name}  ({s.idea.lab}){'  [repli]' if s.idea.fallback else ''}")

    log("5/5 export vers l'écran")
    export = importlib.import_module("pipeline.export")
    screen_stats = export.count_inputs()  # volumes counted in data/ (comments, articles, period), the export's keys
    screen_stats.update(
        signals_read=screen_stats.get("signals_read") or len(signals),
        articles_read=((stats.get("gdelt_content") or {}).get("totals") or {}).get("on_topic", 0),
        trends_judged=len(verdicts),
        products_scored=sum(not p.idea.fallback for p in products),  # fallbacks never reach the screen
        verdicts={k: sum(v.verdict == k for v in verdicts) for k in ("durable", "a-confirmer", "buzz")},
        modules=stats,
    )
    write_json(OUTPUTS / "run_stats.json", screen_stats)
    paths = export.export(verdicts, products, screen_stats)
    log(f"  écrit : {', '.join(str(x) for x in paths.values())}")
    if args.vers_ecran:
        log(f"  copié dans l'écran : {export.copy_to_screen(paths)}")
    log("terminé")
    return 0


if __name__ == "__main__":
    sys.exit(main())
