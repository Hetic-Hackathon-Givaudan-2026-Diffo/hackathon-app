"""Paths, JSON helpers, disk cache and month helpers shared by the bricks (read-only for them)."""

from __future__ import annotations

import hashlib
import json
import os
import tempfile
from dataclasses import is_dataclass
from pathlib import Path

from .contract import REFERENCE_MONTH, to_dict

ROOT = Path(__file__).resolve().parents[2]  # g18-pipeline/
DATA = ROOT / "data"
CACHE = ROOT / "cache"
OUTPUTS = ROOT / "sorties"
PROMPTS = Path(__file__).resolve().parent / "prompts"


def read_json(path: Path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _plain(obj):
    if is_dataclass(obj):
        return to_dict(obj)
    if isinstance(obj, list):
        return [_plain(x) for x in obj]
    if isinstance(obj, dict):
        return {k: _plain(v) for k, v in obj.items()}
    return obj


def write_json(path: Path, obj) -> Path:
    """Atomic write (temporary file then rename), dataclasses converted, UTF-8, readable indentation."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(_plain(obj), f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)
    return path


def cache_key(*parts) -> str:
    return hashlib.sha256(json.dumps(parts, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()[:32]


def cache_get(namespace: str, key: str):
    """The cached value, or None. One JSON file per key: safe with several processes."""
    p = CACHE / namespace / f"{key}.json"
    if p.exists():
        try:
            return read_json(p)
        except json.JSONDecodeError:
            return None
    return None


def cache_put(namespace: str, key: str, value) -> None:
    write_json(CACHE / namespace / f"{key}.json", value)


# ---------------------------------------------------------------- Months


def month_of(date_text: str) -> str:
    """'2024-03-15...' -> '2024-03'."""
    return str(date_text)[:7]


def month_le(a: str, b: str) -> bool:
    """'AAAA-MM' <= 'AAAA-MM'."""
    return a[:7] <= b[:7]


def visible_until(cutoff: str | None) -> str:
    """Last month a computation may read: the cutoff if given, else the last complete month of the data."""
    return (cutoff or REFERENCE_MONTH)[:7]
