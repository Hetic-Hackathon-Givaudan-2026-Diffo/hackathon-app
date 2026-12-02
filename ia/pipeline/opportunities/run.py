"""Pipeline 2, the opportunities: judged trends -> scored products (docs/data/pipeline/contrat.md section 6, docs/data/pipeline/opportunites.md).

CLI (from ia/):  ../.venv/bin/python -m pipeline.opportunities
Reads sorties/cross/verdicts.json when it exists, else the fixture verdicts; writes sorties/opportunities/products.json.
"""

from __future__ import annotations

import logging
import time
from dataclasses import fields
from typing import Callable

from .. import local_ai
from ..common import OUTPUTS, read_json, write_json
from ..contract import (
    PRODUCTS_PER_VERDICT, Curve, Evidence, ProductIdea, ScoredProduct, Signal, TrendVerdict, WhyLine,
)  # fmt: skip
from .catalogue import Catalogue, load_catalogue
from .fixtures import fixture_verdicts
from .proposer import propose
from .scorer import score, slugify

log = logging.getLogger("pipeline.opportunities")

VERDICTS_PATH = OUTPUTS / "cross" / "verdicts.json"
PRODUCTS_PATH = OUTPUTS / "opportunities" / "products.json"
RUN_INFO_PATH = OUTPUTS / "opportunities" / "run_info.json"


def run_opportunities(
    verdicts: list[TrendVerdict],
    catalogue: Catalogue | None = None,
    propose_fn: Callable[..., list[ProductIdea]] = propose,
) -> list[ScoredProduct]:
    """PRODUCTS_PER_VERDICT products per trend (durable 2, a-confirmer 1, buzz 0), scored, unique ids, best first."""
    cat = catalogue or load_catalogue()
    products: list[ScoredProduct] = []
    taken: set[str] = set()
    for v in verdicts:
        n = PRODUCTS_PER_VERDICT.get(v.verdict, 0)
        if n <= 0:
            continue
        for idea in propose_fn(v, n, catalogue=cat)[:n]:
            base = slugify(idea.name)
            pid, k = base, 2
            while pid in taken:
                pid, k = f"{base}-{k}", k + 1
            taken.add(pid)
            products.append(score(idea, v, cat, product_id=pid))
    # A code-built fallback is a placeholder, never an opportunity: it always ranks after the model's products
    # (coordinator fix, 2026-12-02: a fallback came first with 85).
    products.sort(key=lambda p: (p.idea.fallback, -p.score, p.id))
    return products


# ---------------------------------------------------------------- Reading the cross brick's output


def _known(cls, d: dict) -> dict:
    """Only the fields of the dataclass (a newer JSON with extra keys still loads)."""
    names = {f.name for f in fields(cls)}
    return {k: v for k, v in d.items() if k in names}


def _evidence(d: dict) -> Evidence:
    return Evidence(**_known(Evidence, d))


def _signal(d: dict) -> Signal:
    d = _known(Signal, d)
    d["evidence"] = [_evidence(e) for e in d.get("evidence") or []]
    return Signal(**d)


def verdict_from_dict(d: dict) -> TrendVerdict:
    """A TrendVerdict back from its JSON form (common.write_json of the dataclass)."""
    d = _known(TrendVerdict, d)
    d["why"] = [WhyLine(**_known(WhyLine, w)) for w in d.get("why") or []]
    d["evidence"] = [_evidence(e) for e in d.get("evidence") or []]
    d["curve"] = Curve(**_known(Curve, d["curve"])) if d.get("curve") else None
    d["signals"] = [_signal(s) for s in d.get("signals") or []]
    d.setdefault("what_would_change", [])
    return TrendVerdict(**d)


def load_verdicts() -> tuple[list[TrendVerdict], str]:
    """The cross brick's verdicts when they exist, else the fixtures. Returns (verdicts, origin)."""
    if VERDICTS_PATH.exists():
        raw = read_json(VERDICTS_PATH)
        if isinstance(raw, dict):
            raw = raw.get("verdicts", [])
        return [verdict_from_dict(d) for d in raw], "sorties/cross/verdicts.json"
    return fixture_verdicts(), "fixtures (pipeline/opportunities/fixtures.py)"


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    verdicts, origin = load_verdicts()
    log.info("verdicts: %d from %s", len(verdicts), origin)
    up = local_ai.is_up()
    if not up:
        log.warning("local model %s is not available: answers not in the cache will become fallbacks", local_ai.MODEL)
    started = time.time()
    products = run_opportunities(verdicts)
    write_json(PRODUCTS_PATH, products)
    write_json(RUN_INFO_PATH, {
        "verdicts_from": origin,
        "model": local_ai.MODEL,
        "model_up": up,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "seconds": round(time.time() - started, 1),
        "products": len(products),
        "fallbacks": sum(p.idea.fallback for p in products),
        "per_trend": {v.trend: sum(p.idea.trend == v.trend for p in products) for v in verdicts},
    })  # fmt: skip
    log.info("wrote %d products to %s", len(products), PRODUCTS_PATH)
    for p in products:
        tag = " [repli]" if p.idea.fallback else ""
        print(f"{p.score:3d}  {p.criteria}  {p.idea.trend:<12} {p.idea.lab:<17} {p.idea.name}{tag}")


if __name__ == "__main__":
    main()
