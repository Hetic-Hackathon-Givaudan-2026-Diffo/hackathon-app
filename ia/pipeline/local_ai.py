"""The only door to the local model (Ollama). Read-only for the bricks.

ask_json() sends a system prompt and an input, expects a JSON object back, validates it, caches it on disk.
Every answer is frozen once cached (same model + prompt + input -> same answer, no new call): the model is not
reproducible run to run, so the first valid answer is the one we keep (see known-issues of the project).
"""

from __future__ import annotations

import json
import re
import time
from typing import Callable

import requests

from .common import cache_get, cache_key, cache_put

OLLAMA_URL = "http://localhost:11434/api/chat"
MODEL = "qwen3:8b"


class AIError(RuntimeError):
    pass


def _extract_object(text: str) -> dict:
    """The first JSON object found in the text (models sometimes wrap it in prose or code fences)."""
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()
    try:
        obj = json.loads(text)
        if isinstance(obj, dict):
            return obj
    except json.JSONDecodeError:
        pass
    start = text.find("{")
    while start != -1:
        depth = 0
        for i in range(start, len(text)):
            if text[i] == "{":
                depth += 1
            elif text[i] == "}":
                depth -= 1
                if depth == 0:
                    try:
                        return json.loads(text[start : i + 1])
                    except json.JSONDecodeError:
                        break
        start = text.find("{", start + 1)
    raise AIError(f"no JSON object in the answer: {text[:200]!r}")


def _call(system: str, user: str, schema: dict | None, model: str, num_ctx: int, timeout: int) -> str:
    body = {
        "model": model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "stream": False,
        "think": False,  # qwen3: no reasoning trace, much faster
        "keep_alive": "1h",
        "options": {"temperature": 0, "seed": 42, "num_ctx": num_ctx},
    }
    if schema is not None:
        body["format"] = schema
    r = requests.post(OLLAMA_URL, json=body, timeout=timeout)
    if r.status_code != 200:
        raise AIError(f"Ollama {r.status_code}: {r.text[:300]}")
    return r.json()["message"]["content"]


def ask_json(
    system: str,
    user: str,
    *,
    namespace: str,
    schema: dict | None = None,
    validate: Callable[[dict], None] | None = None,
    model: str = MODEL,
    retries: int = 2,
    num_ctx: int = 8192,
    timeout: int = 300,
) -> dict:
    """Ask the local model for a JSON object. Cached under cache/<namespace>/.

    `validate(obj)` raises (any exception) when the object is not acceptable: the call is retried, `retries` times.
    If the server refuses the structured format (`schema`), the call falls back to a plain JSON request.
    Raises AIError when no valid answer could be obtained.
    """
    key = cache_key(model, system, user, schema)
    hit = cache_get(namespace, key)
    if hit is not None:
        return hit["answer"]
    last_error: Exception | None = None
    use_schema = schema
    for attempt in range(retries + 1):
        try:
            raw = _call(system, user, use_schema, model, num_ctx, timeout)
            obj = _extract_object(raw)
            if validate:
                validate(obj)
            cache_put(namespace, key, {"model": model, "at": time.strftime("%Y-%m-%dT%H:%M:%S"), "answer": obj})
            return obj
        except AIError as e:
            last_error = e
            if use_schema is not None and "structured" in str(e).lower():
                use_schema = None  # known Ollama limitation with some models: retry without the schema
        except (requests.RequestException, ValueError, KeyError, TypeError, AssertionError) as e:
            last_error = e
        time.sleep(1 + attempt)
    raise AIError(f"no valid answer after {retries + 1} attempts: {last_error}")


def is_up(model: str = MODEL) -> bool:
    """True when the Ollama server answers and the model is installed."""
    try:
        tags = requests.get("http://localhost:11434/api/tags", timeout=5).json()
        return any(m.get("name", "").startswith(model) for m in tags.get("models", []))
    except requests.RequestException:
        return False
