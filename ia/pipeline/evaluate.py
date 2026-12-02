"""Honest evaluation of the cross (docs/data/pipeline/contrat.md, section 9): after the fact, and replayed at decision dates.

    cd ia && ../.venv/bin/python -m pipeline.evaluate [--skip gdelt_content] [--cutoffs now 2024-06] [--online]

For each cutoff (None = today, then 2024-06, 2024-12, 2025-06, 2025-12): every signal module that imports is run
(modules written by other bricks may be missing or crash: they are recorded and the evaluation goes on without them),
then the forecasts (fast mode for past dates) and the cross. Only then are the results compared with Trend.expected,
an evaluation-only hypothesis: it is never passed to, nor read by, the cross.

gdelt_content (network + local model) is called in its offline mode by default: it reads only its cache, and a trend
not yet read counts as an absent source. --online lets it crawl and call the model (slow).

Measures, per cutoff: each source on its own (+1 against "durable", -1 against "buzz", 0 = abstention), the cross
verdict ("a-confirmer" = abstention), a per-trend table; an ablation (each source removed in turn); a threshold
sensitivity report (0.15 / 0.25 / 0.35; report only, the contract's THRESHOLD is unchanged).

Writes sorties/evaluation/evaluation.json, sorties/evaluation/evaluation.md (French summary for the team) and the
full verdicts of each cutoff in sorties/evaluation/verdicts/.
"""

from __future__ import annotations

import argparse
import importlib
import inspect
import logging
import sys
import time
import traceback
from datetime import date

from . import cross as C
from .common import OUTPUTS, write_json
from .contract import SOURCE_LABEL, SOURCES, THRESHOLD, TRENDS, Signal, Trend

log = logging.getLogger(__name__)

SIGNAL_MODULES = ["google_trends", "gdelt_curve", "youtube_curve", "youtube_comments", "gdelt_content"]
CUTOFFS: list[str | None] = [None, "2024-06", "2024-12", "2025-06", "2025-12"]
SENSITIVITY_THRESHOLDS = [0.15, 0.25, 0.35]
NOT_REPLAYABLE = {"gdelt_content"}  # reads recent articles: returns value 0, confidence 0 when a cutoff is given
OUT_DIR = OUTPUTS / "evaluation"

EXPECTED_DIRECTION = {"durable": 1, "buzz": -1}
VERDICT_DIRECTION = {"durable": 1, "buzz": -1, "a-confirmer": 0}
SHORT = {"google_trends": "Google", "gdelt_curve": "GDELT courbe", "youtube_curve": "YT courbe",
         "gdelt_content": "GDELT articles", "youtube_vocabulary": "YT vocab.", "youtube_negative": "YT négatif"}  # fmt: skip
VERDICT_FR = C.VERDICT_FR


def cutoff_label(cutoff: str | None) -> str:
    return cutoff or "apres-coup"


def cutoff_title(cutoff: str | None) -> str:
    return f"au {cutoff}" if cutoff else "après coup (2026-11)"


def _short_error(exc: BaseException) -> str:
    lines = traceback.format_exception_only(type(exc), exc)
    return " ".join(x.strip() for x in lines)[:400]


# ---------------------------------------------------------------- Running the other bricks


def load_signal_modules(skip: set[str]) -> tuple[dict, dict]:
    """Import every signal module that exists; record the others (missing, import error, skipped)."""
    modules, status = {}, {}
    for name in SIGNAL_MODULES:
        full = f"pipeline.signals.{name}"
        if name in skip:
            status[name] = {"status": "skipped"}
            continue
        try:
            mod = importlib.import_module(full)
        except ModuleNotFoundError as e:
            kind = "missing" if e.name == full else "import_error"
            status[name] = {"status": kind, "error": _short_error(e)}
            continue
        except Exception as e:  # a brick being written may not import yet
            status[name] = {"status": "import_error", "error": _short_error(e)}
            continue
        if not callable(getattr(mod, "compute_signals", None)):
            status[name] = {"status": "import_error", "error": "no compute_signals()"}
            continue
        modules[name] = mod
        status[name] = {"status": "ok"}
    return modules, status


def _accepts(fn, param: str) -> bool:
    try:
        return param in inspect.signature(fn).parameters
    except (TypeError, ValueError):
        return False


def run_signals(modules: dict, cutoff: str | None, trends: list[Trend], online: bool = False) -> tuple[list[Signal], dict]:
    """Every loaded module at this cutoff. A crash is recorded, the others still run.

    Without `online`, a module that offers offline=True (gdelt_content) reads only its cache: the evaluation never
    starts a crawl or the local model. A trend not yet read then gets an empty signal (value 0, confidence 0).
    """
    signals, runs = [], {}
    for name, mod in modules.items():
        t0 = time.time()
        kwargs: dict = {"cutoff": cutoff}
        if not online and cutoff is None and _accepts(mod.compute_signals, "offline"):
            kwargs["offline"] = True
        try:
            got = list(mod.compute_signals(trends, **kwargs))
            bad = [x for x in got if not isinstance(x, Signal)]
            if bad:
                raise TypeError(f"{len(bad)} returned objects are not Signal")
        except Exception as e:
            runs[name] = {"status": "crashed", "error": _short_error(e), "seconds": round(time.time() - t0, 1)}
            log.warning("%s crashed at cutoff %s: %s", name, cutoff, _short_error(e))
            continue
        mismatch = sum(1 for x in got if (x.cutoff or None) != (cutoff[:7] if cutoff else None))
        runs[name] = {"status": "ok", "signals": len(got), "seconds": round(time.time() - t0, 1),
                      "sources": sorted({x.source for x in got}), "cutoff_mismatch": mismatch,
                      "with_confidence": sum(1 for x in got if x.confidence > 0),
                      "mode": "cache" if kwargs.get("offline") else "normal"}  # fmt: skip
        signals += got
    return signals, runs


def load_forecaster() -> tuple[object | None, dict]:
    try:
        mod = importlib.import_module("pipeline.forecasts")
        fn = mod.compute_forecasts
    except Exception as e:
        return None, {"status": "missing" if isinstance(e, ModuleNotFoundError) else "import_error",
                      "error": _short_error(e)}  # fmt: skip
    return fn, {"status": "ok"}


def run_forecasts(fn, cutoff: str | None, trends: list[Trend]) -> tuple[dict, dict]:
    if fn is None:
        return {}, {"status": "absent"}
    kwargs: dict = {"cutoff": cutoff}
    try:
        if "fast" in inspect.signature(fn).parameters and cutoff:
            kwargs["fast"] = True
    except (TypeError, ValueError):
        pass
    t0 = time.time()
    try:
        out = fn(trends, **kwargs)
    except Exception as e:
        log.warning("compute_forecasts crashed at cutoff %s: %s", cutoff, _short_error(e))
        return {}, {"status": "crashed", "error": _short_error(e), "seconds": round(time.time() - t0, 1)}
    return dict(out or {}), {"status": "ok", "forecasts": len(out or {}), "seconds": round(time.time() - t0, 1),
                             "fast": kwargs.get("fast", False)}  # fmt: skip


# ---------------------------------------------------------------- Measures (the only place that reads `expected`)


def tally(directions: dict[str, int], trends: list[Trend]) -> dict:
    """directions: trend -> +1 / 0 / -1. Compared with the evaluation hypothesis `expected`."""
    correct = wrong = abstained = 0
    for t in trends:
        d = directions.get(t.id, 0)
        if d == 0:
            abstained += 1
        elif d == EXPECTED_DIRECTION[t.expected]:
            correct += 1
        else:
            wrong += 1
    n = len(trends)
    decided = correct + wrong
    return {"n": n, "correct": correct, "wrong": wrong, "abstained": abstained,
            "accuracy_decided": round(correct / decided, 3) if decided else None,
            "share_correct": round(correct / n, 3) if n else None,
            "abstention_rate": round(abstained / n, 3) if n else None}  # fmt: skip


def outcome(direction: int, expected: str) -> str:
    if direction == 0:
        return "abstention"
    return "correct" if direction == EXPECTED_DIRECTION[expected] else "wrong"


def verdict_directions(verdicts: dict[str, str]) -> dict[str, int]:
    return {t: VERDICT_DIRECTION[v] for t, v in verdicts.items()}


def evaluate_cutoff(signals: list[Signal], forecasts: dict, trends: list[Trend]) -> dict:
    grouped = C.group_signals(signals, [t.id for t in trends])
    verdicts = C.cross(signals, forecasts, trends)
    base = {v.trend: v.verdict for v in verdicts}

    sources = {}
    for s in SOURCES:
        dirs = {t.id: grouped[t.id][s].value for t in trends if s in grouped[t.id]}
        present = sum(1 for t in trends if s in grouped[t.id] and grouped[t.id][s].confidence > 0)
        sources[s] = {**tally(dirs, trends), "signals": len(dirs), "present": present}

    rows = []
    for t, v in zip(trends, verdicts):
        g = grouped[t.id]
        rows.append({
            "trend": t.id, "name": t.name, "expected": t.expected, "verdict": v.verdict, "score": v.score,
            "confidence": v.confidence, "coverage": v.coverage, "phase": v.phase,
            "outcome": outcome(VERDICT_DIRECTION[v.verdict], t.expected),
            "values": {s: (g[s].value if s in g else None) for s in SOURCES},
            "confidences": {s: (round(g[s].confidence, 3) if s in g else None) for s in SOURCES},
            "rules": {s: (g[s].rule if s in g else None) for s in SOURCES},
            "what_would_change": v.what_would_change,
        })  # fmt: skip

    ablation = {}
    for s in SOURCES:
        without = [x for x in signals if x.source != s]
        g2 = C.group_signals(without, [t.id for t in trends])
        new = {t.id: C.verdict_of(g2[t.id]) for t in trends}
        m = tally(verdict_directions(new), trends)
        base_m = tally(verdict_directions(base), trends)
        ablation[s] = {**m, "delta_correct": m["correct"] - base_m["correct"],
                       "delta_wrong": m["wrong"] - base_m["wrong"],
                       "changed": {t: f"{base[t]} -> {new[t]}" for t in new if new[t] != base[t]}}  # fmt: skip

    sensitivity = {}
    for th in SENSITIVITY_THRESHOLDS:
        new = {t.id: C.verdict_of(grouped[t.id], threshold=th) for t in trends}
        sensitivity[f"{th:.2f}"] = {**tally(verdict_directions(new), trends), "verdicts": new}

    return {"cross": tally(verdict_directions(base), trends), "sources": sources, "trends": rows,
            "ablation": ablation, "sensitivity": sensitivity, "verdicts": verdicts}  # fmt: skip


# ---------------------------------------------------------------- Markdown (French, for the team)


def _pct(x: float | None) -> str:
    return "n.d." if x is None else f"{round(100 * x)} %"


def _jfa(m: dict) -> str:
    return f"{m['correct']} / {m['wrong']} / {m['abstained']}"


def _val(v: int | None) -> str:
    return "absent" if v is None else f"{v:+d}" if v else "0"


def _num(x: float, digits: int = 2) -> str:
    return f"{x:+.{digits}f}".replace(".", ",")


def _plain(x: float, digits: int = 2) -> str:
    return f"{x:.{digits}f}".replace(".", ",")


STATUS_FR = {"ok": "a tourné", "missing": "absent (pas encore écrit)", "import_error": "ne s'importe pas",
             "skipped": "laissé de côté (option --skip)", "crashed": "en panne", "absent": "absent"}  # fmt: skip
OUTCOME_FR = {"correct": "juste", "wrong": "faux", "abstention": "à confirmer"}


def to_markdown(report: dict) -> str:
    cut = report["cutoffs"]
    labels = list(cut)
    L = ["# Évaluation du croisement (pipeline 1)", "",
         f"Produit par `python -m pipeline.evaluate` le {report['date']}. Les chiffres viennent du rejeu réel des briques "
         "présentes ce jour-là (liste ci-dessous).", "",
         "**À lire avant les chiffres.** Le résultat attendu de chaque tendance (5 durables, 5 buzz) est une "
         "hypothèse d'évaluation : le croisement ne la lit jamais. Mais les règles des sources (Valentin, Jae-heun) "
         "ont été réglées en regardant ces mêmes 10 cas : la réussite, surtout après coup, est donc flatteuse. "
         "Seul un test sur des tendances nouvelles dirait la vraie réussite.", "",
         "Lecture : « juste / faux / sans avis ». Une source « sans avis » a rendu 0 (ou rien) ; un verdict « sans avis » "
         "est « à confirmer ». La réussite se calcule sur les cas tranchés (justes divisés par justes plus faux).", ""]  # fmt: skip

    L += ["## Ce qui a tourné", "", "| Brique | État | Remarque |", "|---|---|---|"]
    for name, st in report["modules"].items():
        notes = []
        crashes = [c for c, runs in report["runs"].items() if runs.get(name, {}).get("status") == "crashed"]
        if crashes:
            notes.append("en panne à : " + ", ".join(cutoff_title(None if c == "apres-coup" else c) for c in crashes))
        mism = sum(runs.get(name, {}).get("cutoff_mismatch", 0) for runs in report["runs"].values())
        if mism:
            notes.append(f"{mism} signaux sans la bonne date de décision")
        now = report["runs"].get("apres-coup", {}).get(name, {})
        if now.get("status") == "ok":
            mode = " (lu depuis son cache, sans réseau ni modèle)" if now.get("mode") == "cache" else ""
            notes.append(f"après coup{mode} : un avis pour {now['with_confidence']} tendance(s) sur {len(TRENDS)}"
                         if name != "youtube_comments" else
                         f"après coup : {now['with_confidence']} avis sur {now['signals']} (deux sources)")
        if name in NOT_REPLAYABLE:
            notes.append("ne se rejoue pas à une date passée (rend 0, confiance 0)")
        if st.get("error") and st["status"] != "ok":
            notes.append(st["error"][:120].replace("|", "/"))
        L.append(f"| `{name}` | {STATUS_FR.get(st['status'], st['status'])} | {' ; '.join(notes)} |")
    fst = report["forecasts_module"]
    L.append(f"| `forecasts` | {STATUS_FR.get(fst['status'], fst['status'])} | phase et courbe seulement, "
             "sans effet sur le verdict |")  # fmt: skip
    L.append("")

    L += ["## Résumé", "",
          "| Date de décision | Verdicts justes / faux / à confirmer | Réussite sur les cas tranchés | Part à confirmer |",
          "|---|---|---|---|"]  # fmt: skip
    for lab in labels:
        m = cut[lab]["cross"]
        L.append(f"| {cut[lab]['title']} | {_jfa(m)} | {_pct(m['accuracy_decided'])} | {_pct(m['abstention_rate'])} |")
    L.append("")

    L += ["## Chaque source seule", "", "Juste / faux / sans avis, puis la réussite sur les cas tranchés.", "",
          "| Source | " + " | ".join(cut[lab]["title"] for lab in labels) + " |",
          "|---|" + "---|" * len(labels)]  # fmt: skip
    for s in SOURCES:
        cells = []
        for lab in labels:
            m = cut[lab]["sources"][s]
            cells.append("rien" if m["signals"] == 0 else f"{_jfa(m)} ({_pct(m['accuracy_decided'])})")
        L.append(f"| {SOURCE_LABEL[s]} | " + " | ".join(cells) + " |")
    L += ["| **Croisement** | " + " | ".join(f"{_jfa(cut[lab]['cross'])} ({_pct(cut[lab]['cross']['accuracy_decided'])})"
                                             for lab in labels) + " |", ""]  # fmt: skip

    L += ["## Tendance par tendance", ""]
    for lab in labels:
        L += [f"### {cut[lab]['title']}", "",
              "| Tendance | Attendu | " + " | ".join(SHORT[s] for s in SOURCES) +
              " | Verdict | Score | Confiance | Couverture | Résultat |",
              "|---|---|" + "---|" * len(SOURCES) + "---|---|---|---|---|"]  # fmt: skip
        for r in cut[lab]["trends"]:
            L.append(f"| {r['name']} | {r['expected']} | " + " | ".join(_val(r["values"][s]) for s in SOURCES) +
                     f" | {VERDICT_FR[r['verdict']]} | {_num(r['score'])} | {_plain(r['confidence'])} | "
                     f"{_plain(r['coverage'])} | {OUTCOME_FR[r['outcome']]} |")  # fmt: skip
        L.append("")

    L += ["## Ablation : chaque source retirée tour à tour", "",
          "La source retirée devient absente (elle garde son poids au dénominateur, comme une source qui ne sait pas). "
          "Case : verdicts justes / faux / à confirmer, et l'écart de verdicts justes par rapport au croisement complet.",
          "", "| Source retirée | " + " | ".join(cut[lab]["title"] for lab in labels) + " |",
          "|---|" + "---|" * len(labels)]  # fmt: skip
    for s in SOURCES:
        cells = []
        for lab in labels:
            a = cut[lab]["ablation"][s]
            d = a["delta_correct"]
            cells.append(f"{_jfa(a)} ({d:+d})" if d else f"{_jfa(a)} (=)")
        L.append(f"| {SOURCE_LABEL[s]} | " + " | ".join(cells) + " |")
    L.append("")
    names = {t.id: t.name for t in TRENDS}
    changes = []
    for lab in labels:
        for s in SOURCES:
            moves: dict[tuple[str, str], list[str]] = {}
            for t, ch in cut[lab]["ablation"][s]["changed"].items():
                a, b = ch.split(" -> ")
                moves.setdefault((a, b), []).append(names.get(t, t))
            if moves:
                parts = [f"{', '.join(ts)} de « {VERDICT_FR[a]} » à « {VERDICT_FR[b]} »" for (a, b), ts in moves.items()]
                changes.append(f"- {cut[lab]['title']}, sans {SOURCE_LABEL[s]} : {' ; '.join(parts)}.")
    L += (["Verdicts qui changent :", ""] + changes if changes else ["Aucun verdict ne change quand on retire une source."])
    L.append("")

    L += ["## Sensibilité au seuil (pour information)", "",
          f"Le seuil du contrat reste {_plain(THRESHOLD)}. Case : justes / faux / à confirmer.", "",
          "| Seuil | " + " | ".join(cut[lab]["title"] for lab in labels) + " |", "|---|" + "---|" * len(labels)]
    for th in report["sensitivity_thresholds"]:
        L.append(f"| {_plain(th)} | " + " | ".join(_jfa(cut[lab]["sensitivity"][f"{th:.2f}"]) for lab in labels) + " |")
    L.append("")

    L += ["## Limites", "",
          "- 10 cas seulement, et ce sont ceux qui ont servi à régler les règles des sources : la réussite est flatteuse.",
          "- Le contenu des articles GDELT ne se rejoue pas à une date passée : à chaque date de décision, la source rend "
          "0 avec une confiance 0. Son poids (0,25) reste au dénominateur : les scores du rejeu sont plus proches de 0 et "
          "le croisement s'abstient plus souvent. C'est voulu (on ne sait pas ce que disaient les articles à cette date).",
          "- Le résultat attendu est une hypothèse de l'équipe, pas une vérité mesurée.",
          "- Une date de décision ne coupe que les données que chaque source sait dater ; les commentaires YouTube ont été "
          "choisis à la main en 2026 (les vidéos retenues le sont en connaissant la suite).", ""]  # fmt: skip
    for name, r in report["runs"].get("apres-coup", {}).items():
        if r.get("mode") == "cache" and r.get("with_confidence", 0) < r.get("signals", 0):
            L.append(f"- `{name}` n'avait lu, au moment de l'évaluation, que {r['with_confidence']} tendance(s) sur "
                     f"{r['signals']} (son cache) : pour les autres, il compte comme une source absente. Relancer "
                     "l'évaluation quand son cache est complet.")
    missing = [n for n, st in report["modules"].items() if st["status"] != "ok"]
    if missing:
        L.append(f"- Briques absentes de cette évaluation : {', '.join(missing)}. Leur poids reste au dénominateur.")
        L.append("")
    return "\n".join(L)


# ---------------------------------------------------------------- CLI


def run(cutoffs: list[str | None], skip: set[str], trends: list[Trend] = TRENDS, online: bool = False) -> dict:
    modules, status = load_signal_modules(skip)
    forecaster, f_status = load_forecaster()
    report: dict = {"date": date.today().isoformat(), "modules": status, "forecasts_module": f_status,
                    "sensitivity_thresholds": SENSITIVITY_THRESHOLDS, "threshold": THRESHOLD,
                    "not_replayable": sorted(NOT_REPLAYABLE), "online": online, "runs": {}, "forecast_runs": {},
                    "cutoffs": {}}  # fmt: skip
    for cutoff in cutoffs:
        lab = cutoff_label(cutoff)
        print(f"[{time.strftime('%H:%M:%S')}] date de décision : {cutoff_title(cutoff)}", flush=True)
        signals, runs = run_signals(modules, cutoff, trends, online)
        for name, r in runs.items():
            print(f"    {name:<18} {r['status']:<8} {r.get('signals', '')} {r.get('error', '')}", flush=True)
        forecasts, f_run = run_forecasts(forecaster, cutoff, trends)
        print(f"    {'forecasts':<18} {f_run['status']}", flush=True)
        result = evaluate_cutoff(signals, forecasts, trends)
        write_json(OUT_DIR / "verdicts" / f"{lab}.json", result.pop("verdicts"))
        report["runs"][lab] = runs
        report["forecast_runs"][lab] = f_run
        report["cutoffs"][lab] = {"cutoff": cutoff, "title": cutoff_title(cutoff), "signals": len(signals), **result}
        m = result["cross"]
        print(f"    croisement : {m['correct']} justes, {m['wrong']} faux, {m['abstained']} à confirmer", flush=True)
    return report


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Évaluation du croisement : après coup et aux dates de décision")
    p.add_argument("--skip", action="append", default=[], choices=SIGNAL_MODULES,
                   help="module de signaux à laisser de côté (répétable)")  # fmt: skip
    p.add_argument("--cutoffs", nargs="*", help="dates AAAA-MM ; « now » pour après coup (défaut : toutes)")
    p.add_argument("--online", action="store_true",
                   help="laisse le contenu GDELT lire Internet et appeler le modèle (sinon : son cache seulement)")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
    cutoffs = CUTOFFS if not args.cutoffs else [None if c == "now" else c for c in args.cutoffs]
    report = run(cutoffs, set(args.skip), online=args.online)
    write_json(OUT_DIR / "evaluation.json", report)
    (OUT_DIR / "evaluation.md").write_text(to_markdown(report), encoding="utf-8")
    print(f"écrit : {OUT_DIR / 'evaluation.json'}, {OUT_DIR / 'evaluation.md'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
