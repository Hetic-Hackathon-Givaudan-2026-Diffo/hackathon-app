"""Fixture TrendVerdicts for the opportunities brick, used by its tests and by a first run while the cross
brick is not ready (sorties/cross/verdicts.json missing).

The figures are realistic but NOT computed from data: signal values and confidences are written by hand after
the team's first results (Valentin's curve rules, Ayoub's forecasts, 02/12). Score, coverage, agreement and
confidence are then derived with the formulas of docs/data/pipeline/contrat.md section 4, so the verdicts are self-consistent.
"""

from __future__ import annotations

from ..contract import (
    MIN_COVERAGE, PEAK_FACTOR, RECENT_PEAK_MONTHS, SOURCE_FAMILY, SOURCE_LABEL, SOURCES, THRESHOLD, TREND_BY_ID, WEIGHTS,
    Signal, TrendVerdict, WhyLine,
)  # fmt: skip

# (source, value, confidence, months_since_peak, reason) per trend; phase, momentum, growth_yoy from the forecasts
_FIXTURES: dict[str, dict] = {
    "hojicha": {
        "phase": "croissance", "momentum": 0.36, "growth_yoy": 1.36,
        "signals": [
            ("google_trends", 1, 0.9, 1, "Moyenne de la dernière année à 82 sur 100, contre 15 la première année : 5,4 fois plus haut."),
            ("gdelt_curve", 1, 0.6, 2, "3,1 fois plus d'articles citent le hojicha sur les 12 derniers mois que sur les 12 précédents."),
            ("youtube_curve", 0, 0.4, 9, "Les commentaires restent réguliers, sans montée nette sur un an (+4 %)."),
            ("gdelt_content", 1, 0.7, None, "7 articles sur 10 décrivent le hojicha comme une boisson installée dans les cafés."),
            ("youtube_vocabulary", 1, 0.6, None, "62 % des commentaires jugés parlent d'un goût adopté plutôt que d'une mode."),
            ("youtube_negative", -1, 0.5, None, "23 % de commentaires négatifs, au-dessus du seuil de 20 %."),
        ],
    },
    "hot_honey": {
        "phase": "croissance", "momentum": 0.39, "growth_yoy": 1.39,
        "signals": [
            ("google_trends", 1, 0.9, 6, "Moyenne de la dernière année à 81 sur 100, contre 24 la première année : 3,4 fois plus haut."),
            ("gdelt_curve", 1, 0.6, 4, "2,2 fois plus d'articles citent le hot honey sur les 12 derniers mois que sur les 12 précédents."),
            ("youtube_curve", 0, 0.3, 11, "Peu de commentaires datés : 140 sur deux ans, pas de tendance nette."),
            ("gdelt_content", 1, 0.6, None, "6 articles sur 10 parlent du hot honey en rayon ou à la carte, pas d'un défi en ligne."),
            ("youtube_vocabulary", 0, 0.5, None, "Avis partagés : 48 % des commentaires parlent d'adoption, 52 % de curiosité."),
            ("youtube_negative", -1, 0.4, None, "21 % de commentaires négatifs, juste au-dessus du seuil de 20 %."),
        ],
    },
    "matcha": {
        "phase": "maturite", "momentum": 0.14, "growth_yoy": 1.14,
        "signals": [
            ("google_trends", 1, 0.9, 3, "Moyenne de la dernière année à 81 sur 100, contre 21 la première année : 3,8 fois plus haut."),
            ("gdelt_curve", 1, 0.7, 5, "1,6 fois plus d'articles citent le matcha sur les 12 derniers mois que sur les 12 précédents."),
            ("youtube_curve", -1, 0.5, 20, "Les commentaires baissent de 35 % sur un an."),
            ("gdelt_content", 1, 0.8, None, "8 articles sur 10 traitent le matcha comme un produit installé (rayons, cafés, recettes)."),
            ("youtube_vocabulary", 1, 0.6, None, "58 % des commentaires jugés parlent d'une habitude, pas d'une mode."),
            ("youtube_negative", 0, 0.6, None, "Ressenti négatif dans la moyenne : 14 % des commentaires."),
        ],
    },
    "yuzu": {  # no GDELT data for yuzu (gdelt_key None in contract.TRENDS)
        "phase": "maturite", "momentum": -0.14, "growth_yoy": 0.86,
        "signals": [
            ("google_trends", 1, 0.6, 41, "Les 3 derniers mois sont à 53 % du sommet de 2023 ; 60 mois sur 60 au-dessus de 40 % du sommet."),
            ("gdelt_curve", 0, 0.0, None, "Pas de données GDELT pour ce produit."),
            ("youtube_curve", -1, 0.4, 26, "Les commentaires baissent de 40 % sur un an."),
            ("gdelt_content", 0, 0.0, None, "Pas de données GDELT pour ce produit."),
            ("youtube_vocabulary", 1, 0.5, None, "55 % des commentaires jugés parlent d'un goût adopté."),
            ("youtube_negative", 0, 0.4, None, "Ressenti négatif dans la moyenne : 12 % des commentaires."),
        ],
    },
    "crookie": {  # a buzz: no product expected
        "phase": "declin", "momentum": -0.29, "growth_yoy": 0.71,
        "signals": [
            ("google_trends", -1, 0.9, 31, "La dernière année n'en garde que 39 % : la montée est retombée."),
            ("gdelt_curve", -1, 0.6, 30, "Les articles qui citent le crookie ont baissé de 70 % depuis le sommet."),
            ("youtube_curve", -1, 0.5, 30, "Les commentaires ont presque disparu depuis 2024."),
            ("gdelt_content", -1, 0.6, None, "6 articles sur 10 parlent d'une mode virale."),
            ("youtube_vocabulary", -1, 0.5, None, "64 % des commentaires parlent de curiosité ou de mode."),
            ("youtube_negative", 0, 0.4, None, "Ressenti négatif dans la moyenne : 15 % des commentaires."),
        ],
    },
}

FIXTURE_TRENDS = list(_FIXTURES)


def _verdict(trend_id: str) -> TrendVerdict:
    spec = _FIXTURES[trend_id]
    signals = [
        Signal(trend=trend_id, source=src, family=SOURCE_FAMILY[src], value=val, confidence=conf, rule="fixture",
               reasons=[reason], months_since_peak=msp)  # fmt: skip
        for src, val, conf, msp, reason in spec["signals"]
    ]
    total = sum(WEIGHTS.values())
    eff = {}
    for s in signals:
        peak = PEAK_FACTOR if (SOURCE_FAMILY[s.source] == "attention" and s.months_since_peak is not None
                               and s.months_since_peak < RECENT_PEAK_MONTHS) else 1.0  # fmt: skip
        eff[s.source] = WEIGHTS[s.source] * s.confidence * peak
    score = sum(eff[s.source] * s.value for s in signals) / total
    coverage = sum(WEIGHTS[s.source] for s in signals if s.confidence > 0) / total
    nonzero = [s for s in signals if s.value != 0]
    sign = 1 if score > 0 else -1 if score < 0 else 0
    den = sum(eff[s.source] for s in nonzero)
    agreement = (sum(eff[s.source] for s in nonzero if s.value == sign) / den) if den > 0 else 1.0
    confidence = agreement * coverage
    families_plus = {s.family for s in signals if s.value == 1}
    if score >= THRESHOLD and families_plus >= {"attention", "content"} and coverage >= MIN_COVERAGE:
        verdict = "durable"
    elif score <= -THRESHOLD and coverage >= MIN_COVERAGE:
        verdict = "buzz"
    else:
        verdict = "a-confirmer"
    by_source = {s.source: s for s in signals}
    why = [
        WhyLine(source=src, label=SOURCE_LABEL[src], family=SOURCE_FAMILY[src], value=by_source[src].value,
                weight=WEIGHTS[src], effective_weight=round(eff[src], 4), confidence=by_source[src].confidence,
                reason=by_source[src].reasons[0])  # fmt: skip
        for src in SOURCES
    ]
    return TrendVerdict(
        trend=trend_id, name=TREND_BY_ID[trend_id].name, verdict=verdict, score=round(score, 4),
        confidence=round(confidence, 4), coverage=round(coverage, 4), phase=spec["phase"], why=why,
        what_would_change=[], evidence=[], curve=None, momentum=spec["momentum"], growth_yoy=spec["growth_yoy"],
        signals=signals,
    )  # fmt: skip


def fixture_verdicts() -> list[TrendVerdict]:
    """Hojicha, hot honey and matcha (durable), yuzu (a-confirmer), crookie (buzz)."""
    return [_verdict(t) for t in FIXTURE_TRENDS]
