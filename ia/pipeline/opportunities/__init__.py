"""Pipeline 2, the opportunities (docs/data/pipeline/contrat.md section 6, docs/data/pipeline/opportunites.md).

run_opportunities(verdicts) -> list[ScoredProduct]; CLI: ../.venv/bin/python -m pipeline.opportunities (from ia/).
"""

from .proposer import propose
from .run import run_opportunities
from .scorer import score

__all__ = ["propose", "run_opportunities", "score"]
