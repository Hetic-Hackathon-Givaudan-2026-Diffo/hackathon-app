"""Source "gdelt_content" (family "content"): what the press really says about each trend.

For each trend: the live articles of the last 3 months (sources/articles.py: GDELT list, polite page reading),
then qwen3:8b reads each on-topic article and says whether it describes lasting adoption (+1), a short-lived
buzz (-1) or nothing about durability (0), with a verbatim quote checked by the code. One signal per trend.

Aggregation (documented in docs/data/pipeline/contenu-gdelt.md):
- informative = count(+1) + count(-1) among the on-topic articles;
- informative < 3: value 0 (rule "trop_peu"), confidence 0;
- else balance = (plus - minus) / informative: >= 0.3 -> +1, <= -0.3 -> -1, else 0 ("partage");
- confidence = min(1, informative / 10) * min(1, |balance| + 0.3).

Not replayable: the DOC API only covers the last 3 months, so with a cutoff every signal is empty.
Run: cd ia && ../.venv/bin/python -m pipeline.signals.gdelt_content [--offline] [trend ids]
"""

from __future__ import annotations

import logging
import re
import time

from .. import common, local_ai
from ..contract import REFERENCE_MONTH, Evidence, Signal, Trend, empty_signal
from ..sources import articles

log = logging.getLogger(__name__)

SOURCE = "gdelt_content"
NS_JUDGE = "gdelt_content/judge"
NS_JUDGE_FAILED = "gdelt_content/judge_failed"  # articles whose two tries were both rejected
RUN_DIR = "gdelt_content/run"  # under cache/: details of the last run and its statistics

MIN_INFORMATIVE = 3  # below this many +1/-1 articles, the source does not speak
BALANCE_THRESHOLD = 0.3
CONFIDENCE_FULL_AT = 10  # informative articles needed for full confidence
CONFIDENCE_FLOOR = 0.3  # added to |balance| in the confidence
MAX_EVIDENCE = 4
MODEL_CHARS = 6000  # characters of article text sent to the model
QUOTE_MAX = 280
QUOTE_MIN = 15
MODEL_WAIT_MAX_S = 60 * 60  # wait for the local model up to 60 minutes...
MODEL_WAIT_EVERY_S = 120  # ... checking every 2 minutes

# Neutral definitions sent to the model so it can tell the trend from homonyms ("prime", "smash"...).
# They describe what the thing is, never whether it lasted.
TREND_DEFINITIONS = {
    "matcha": "finely ground Japanese green tea powder, drunk as tea or lattes and used as a flavor",
    "hojicha": "Japanese roasted green tea, drunk as tea or lattes and used as a flavor",
    "hot_honey": "honey infused with chili peppers, used as a condiment or a flavor",
    "smash_burger": "a burger whose beef patty is pressed thin on a hot griddle",
    "yuzu": "an East Asian citrus fruit, used as a flavor in drinks, sauces and desserts",
    "prime_drink": "the Prime Hydration and Prime Energy drinks, a beverage brand of Logan Paul and KSI",
    "grimace_shake": "the purple Grimace milkshake from McDonald's",
    "crookie": "a pastry made of a croissant filled or topped with cookie dough",
    "lunchly": "the Lunchly packaged lunch kits of MrBeast, Logan Paul and KSI",
    "chamoy_pickle": "a pickle coated with or soaked in chamoy (a Mexican sweet, sour and spicy sauce), often with candy",
}

# The model writes the fields in this order: the quote (the evidence) comes before the value it supports.
SCHEMA = {
    "type": "object",
    "properties": {
        "on_topic": {"type": "boolean"},
        "quote": {"type": "string"},
        "value": {"type": "integer", "enum": [-1, 0, 1]},
        "reason_fr": {"type": "string"},
    },
    "required": ["on_topic", "quote", "value", "reason_fr"],
}

CORRECTION_NOTE = (
    "\n\nIMPORTANT: your previous answer was rejected because its quote was not copied exactly from the ARTICLE "
    "text above or was too long. Copy one sentence, or a continuous part of it, character for character, at most "
    f"{QUOTE_MAX} characters, without '...' and without '[...]'."
)

_MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre",
              "novembre", "décembre"]  # fmt: skip

_LAST_STATS: dict = {}


# ---------------------------------------------------------------- Quote check


# Typographic glyphs only: every quotation mark counts as the same character (models swap " and ' freely).
_QUOTE_MARKS = [0x22, 0x2018, 0x2019, 0x201A, 0x201B, 0x2032, 0x201C, 0x201D, 0x201E, 0x2033, 0xAB, 0xBB]
_DASHES = [0x2013, 0x2014, 0x2212]
_SPACES = [0xA0, 0x2009, 0x202F]
_GLYPHS = {c: "'" for c in _QUOTE_MARKS} | {c: "-" for c in _DASHES} | {c: " " for c in _SPACES}


def _normalize_with_map(s: str) -> tuple[str, list[int]]:
    """Whitespace collapsed, quotation marks and dashes made plain, lowercase; with the index of each char."""
    out, idx, prev_space = [], [], True
    for i, ch in enumerate(s):
        ch = ch.translate(_GLYPHS)
        if ch.isspace():
            if prev_space:
                continue
            out.append(" ")
            idx.append(i)
            prev_space = True
        else:
            low = ch.lower()
            out.append(low if len(low) == 1 else ch)
            idx.append(i)
            prev_space = False
    return "".join(out), idx


def _clean_quote(quote: str) -> str:
    q = (quote or "").strip()
    q = re.sub(r"(\.\.\.|…)$", "", q).strip()  # a trailing ellipsis added by the model
    return q.strip(" \"'“”‘’«»").strip()


def find_quote(article: str, quote: str) -> str | None:
    """The exact span of the article that matches the quote after normalization, or None (invented quote)."""
    q, _ = _normalize_with_map(_clean_quote(quote))
    q = q.strip()
    if not q:
        return None
    a, idx = _normalize_with_map(article or "")
    pos = a.find(q)
    if pos < 0:
        return None
    return article[idx[pos] : idx[pos + len(q) - 1] + 1]


def make_validator(article: str):
    """validate(obj) for local_ai.ask_json: raises ValueError on wrong types or an invented or overlong quote."""

    def validate(obj: dict) -> None:
        if not isinstance(obj.get("on_topic"), bool):
            raise ValueError("on_topic must be a boolean")
        v = obj.get("value")
        if isinstance(v, bool) or not isinstance(v, int) or v not in (-1, 0, 1):
            raise ValueError("value must be -1, 0 or 1")
        if not isinstance(obj.get("quote"), str) or not isinstance(obj.get("reason_fr"), str):
            raise ValueError("quote and reason_fr must be strings")
        if not obj["reason_fr"].strip():
            raise ValueError("reason_fr is empty")
        quote = obj["quote"].strip()
        if not quote and not obj["on_topic"]:
            return  # an off-topic article may come without a quote
        span = find_quote(article, quote)
        if span is None:
            raise ValueError("quote not found in the article")
        if not obj["on_topic"]:
            return
        if len(span) < QUOTE_MIN or len(span) > QUOTE_MAX:
            raise ValueError(f"quote length {len(span)} outside {QUOTE_MIN}-{QUOTE_MAX}")

    return validate


# ---------------------------------------------------------------- What the model reads


def excerpt_for_model(text: str, pattern: str, budget: int = MODEL_CHARS) -> str:
    """At most `budget` characters, centered on the paragraphs that match the trend's regex ("[...]" marks gaps)."""
    text = (text or "").strip()
    if len(text) <= budget:
        return text
    rx = re.compile(pattern)
    cap = budget // 2

    def trim(p: str) -> str:  # an oversized paragraph keeps a window around its first mention
        if len(p) <= cap:
            return p
        m = rx.search(p.lower())
        start = max(0, (m.start() if m else 0) - cap // 2)
        return p[start : start + cap].strip()

    paras = [trim(p.strip()) for p in text.split("\n") if p.strip()]
    hits = [i for i, p in enumerate(paras) if rx.search(p.lower())] or [0]
    chosen: set[int] = set()
    size = 0

    def add(i: int) -> None:
        nonlocal size
        if 0 <= i < len(paras) and i not in chosen and size + len(paras[i]) + 1 <= budget:
            chosen.add(i)
            size += len(paras[i]) + 1

    for i in hits:  # the mentions first, then their neighbours, ring after ring
        add(i)
    for radius in range(1, len(paras)):
        for h in hits:
            add(h - radius)
            add(h + radius)
    out, last = [], None
    for i in sorted(chosen):
        if last is not None and i != last + 1:
            out.append("[...]")
        out.append(paras[i])
        last = i
    return "\n".join(out)


def definition(trend: Trend) -> str:
    return TREND_DEFINITIONS.get(trend.id, f"search terms: {trend.gdelt_query}")


def article_title(art: dict) -> str:
    title = (art["page"].get("title") or art.get("gdelt_title") or "").strip()
    return re.sub(r"\s+", " ", title)[:200]


def user_message(trend: Trend, art: dict) -> str:
    return (
        f"TREND: {trend.name} ({definition(trend)})\n"
        f"TITLE: {article_title(art)}\n"
        f"SITE: {art['domain']}\n"
        f"DATE: {art['date']}\n"
        f"ARTICLE:\n{excerpt_for_model(art['page'].get('text', ''), trend.pattern)}"
    )


def system_prompt() -> str:
    return (common.PROMPTS / "judge_article.md").read_text(encoding="utf-8")


def _article_body(art: dict) -> str:
    return article_title(art) + "\n" + (art["page"].get("text") or "")


def _clean_fr(s: str) -> str:
    s = re.sub(r"\s*[" + chr(0x2014) + chr(0x2013) + r"]\s*", ", ", (s or "").strip())  # no long dash on screen
    return re.sub(r"\s+", " ", s)


class NotJudgedYet(Exception):
    """Offline mode: the model never judged this article (no cached answer, no recorded failure)."""


def _cached_answer(system: str, user: str) -> dict | None:
    hit = common.cache_get(NS_JUDGE, common.cache_key(local_ai.MODEL, system, user, SCHEMA))
    return hit["answer"] if hit is not None else None


def judge(trend: Trend, art: dict, offline: bool = False) -> dict | None:
    """The model's judgment of one article: {on_topic, value, quote (exact article span), reason_fr}, or None when
    the model gave no valid answer. Offline: cached answers only; raises NotJudgedYet when there is none."""
    system, user = system_prompt(), user_message(trend, art)
    body = _article_body(art)
    validate = make_validator(body)
    messages = [user, user + CORRECTION_NOTE]  # a different input gives the model a real second chance
    failed_key = common.cache_key(local_ai.MODEL, system, user, SCHEMA)
    ans = next((a for a in (_cached_answer(system, m) for m in messages) if a is not None), None)
    if ans is None and common.cache_get(NS_JUDGE_FAILED, failed_key) is not None:
        return None  # both tries were rejected before: the model is deterministic, no new call
    if ans is None and offline:
        raise NotJudgedYet(art["url"])
    if ans is None:
        last = None
        for message in messages:
            try:
                ans = local_ai.ask_json(system, message, namespace=NS_JUDGE, schema=SCHEMA, validate=validate)
                break
            except local_ai.AIError as e:
                last = e
                log.warning("judge failed for %s (%s): %s", trend.id, art["url"], e)
        if ans is None:
            if local_ai.is_up():  # a rejected answer, not a server outage: remember it
                common.cache_put(NS_JUDGE_FAILED, failed_key, {"url": art["url"], "error": str(last)[:300],
                                                               "at": time.strftime("%Y-%m-%dT%H:%M:%S")})  # fmt: skip
            return None
    on_topic = bool(ans["on_topic"])
    span = find_quote(body, ans["quote"]) if ans["quote"].strip() else None
    return {
        "on_topic": on_topic,
        "value": int(ans["value"]) if on_topic else 0,
        "quote": (span or "").strip(),
        "reason_fr": _clean_fr(ans["reason_fr"]),
    }


def _is_cached(system: str, user: str) -> bool:
    """True when local_ai.ask_json already holds this answer on disk (same key formula as ask_json)."""
    return common.cache_get(NS_JUDGE, common.cache_key(local_ai.MODEL, system, user, SCHEMA)) is not None


def _judgment_cached(trend: Trend, art: dict) -> bool:
    system, user = system_prompt(), user_message(trend, art)
    failed = common.cache_get(NS_JUDGE_FAILED, common.cache_key(local_ai.MODEL, system, user, SCHEMA)) is not None
    return failed or any(_is_cached(system, u) for u in (user, user + CORRECTION_NOTE))


def wait_for_model(max_wait_s: float | None = None, every_s: float | None = None) -> bool:
    """Wait until the local model answers (checked every 2 minutes, up to 60 minutes)."""
    max_wait_s = MODEL_WAIT_MAX_S if max_wait_s is None else max_wait_s
    every_s = MODEL_WAIT_EVERY_S if every_s is None else every_s
    deadline = time.monotonic() + max_wait_s
    while True:
        if local_ai.is_up():
            return True
        if time.monotonic() >= deadline:
            return False
        log.warning("local model %s not available yet: next check in %d s", local_ai.MODEL, every_s)
        articles._sleep(every_s)


# ---------------------------------------------------------------- Aggregation


def aggregate(values: list[int]) -> dict:
    """Values of the on-topic articles -> {value, rule, plus, zero, minus, informative, balance, confidence}."""
    plus, minus = values.count(1), values.count(-1)
    zero = len(values) - plus - minus
    informative = plus + minus
    out = {"plus": plus, "zero": zero, "minus": minus, "informative": informative, "balance": None,
           "value": 0, "rule": "trop_peu", "confidence": 0.0}  # fmt: skip
    if informative < MIN_INFORMATIVE:
        return out
    balance = (plus - minus) / informative
    out["balance"] = round(balance, 3)
    if balance >= BALANCE_THRESHOLD:
        out.update(value=1, rule="adoption")
    elif balance <= -BALANCE_THRESHOLD:
        out.update(value=-1, rule="effet_de_mode")
    else:
        out.update(value=0, rule="partage")
    out["confidence"] = confidence(informative, balance)
    return out


def confidence(informative: int, balance: float) -> float:
    """min(1, informative / 10) x min(1, |balance| + 0.3); 0 below 3 informative articles."""
    if informative < MIN_INFORMATIVE:
        return 0.0
    return round(min(1.0, informative / CONFIDENCE_FULL_AT) * min(1.0, abs(balance) + CONFIDENCE_FLOOR), 3)


def reliability(trend: Trend, art: dict, quote: str, window_days: tuple[str, str]) -> int:
    """Evidence reliability, 0-100: 40, +20 trend in the title, +15 trend in the quote, +15 full text read
    (>= 1500 characters), +10 the page's own date falls in the 3-month window."""
    r = 40
    if articles.mentions_trend(trend, article_title(art)):
        r += 20
    if articles.mentions_trend(trend, quote):
        r += 15
    if (art["page"].get("text_chars") or 0) >= 1500:
        r += 15
    page_date = str(art["page"].get("date") or "")[:10]
    if page_date and window_days[0] <= page_date <= window_days[1]:
        r += 10
    return min(100, r)


# ---------------------------------------------------------------- French sentences


def _plural(n: int, singular: str, plural: str) -> str:
    return singular if n == 1 else plural


def _verb_phrase(n: int, rest: str) -> str:
    if n == 0:
        return f"aucun ne décrit {rest}"
    return f"{n} {_plural(n, 'décrit', 'décrivent')} {rest}"


def _window_fr(start: str, end: str) -> str:
    m1, m2, year = int(start[4:6]), int(end[4:6]), end[:4]
    if start[:4] != year:
        return f"de {_MONTHS_FR[m1 - 1]} {start[:4]} à {_MONTHS_FR[m2 - 1]} {year}"
    return f"de {_MONTHS_FR[m1 - 1]} à {_MONTHS_FR[m2 - 1]} {year}"


def _day(gdelt_dt: str) -> str:
    return f"{gdelt_dt[:4]}-{gdelt_dt[4:6]}-{gdelt_dt[6:8]}"


def reasons_fr(m: dict, agg: dict) -> list[str]:
    n, plus, minus, zero, inf = m["on_topic"], agg["plus"], agg["minus"], agg["zero"], agg["informative"]
    head = f"Sur {n} {_plural(n, 'article lu qui parle', 'articles lus qui parlent')} vraiment du produit, "
    parts = [_verb_phrase(plus, "une adoption durable"), _verb_phrase(minus, "un effet de mode")]
    if zero:
        parts.append(f"{zero} {_plural(zero, "n'en dit rien", "n'en disent rien")}")
    first = head + ", ".join(parts[:-1]) + " et " + parts[-1] + "."
    if agg["rule"] == "adoption":
        second = f"Les articles qui se prononcent penchent nettement vers une adoption durable ({plus} contre {minus})."
    elif agg["rule"] == "effet_de_mode":
        second = f"Les articles qui se prononcent penchent nettement vers un effet de mode ({minus} contre {plus})."
    elif agg["rule"] == "partage":
        second = f"La presse est partagée ({plus} pour une adoption durable, {minus} pour un effet de mode) : à confirmer."
    elif inf == 0:
        second = f"Aucun article ne se prononce sur la durée : trop peu pour juger (il en faut au moins {MIN_INFORMATIVE})."
    else:
        second = (f"Seulement {inf} {_plural(inf, 'article se prononce', 'articles se prononcent')} sur la durée : "
                  f"trop peu pour juger (il en faut au moins {MIN_INFORMATIVE}).")  # fmt: skip
    third = (f"Lecture : {m['read']} {_plural(m['read'], 'page lue', 'pages lues')} sur {m['picked']} "
             f"{_plural(m['picked'], 'retenue', 'retenues')} parmi {m['listed']} articles trouvés par GDELT "
             f"(presse en anglais, {m['window_fr']}).")  # fmt: skip
    return [first, second, third]


# ---------------------------------------------------------------- One trend


def _empty(trend: Trend, reason: str, rule: str, measures: dict | None = None) -> Signal:
    s = empty_signal(trend.id, SOURCE, reason, rule=rule)
    s.measures = measures or {}
    return s


def _measures(c: dict) -> dict:
    counts = articles.outcome_counts(c)
    picked = len(c["articles"])
    m = {
        "query": c["query"], "window_start": _day(c["window"][0]), "window_end": _day(c["window"][1]),
        "window_fr": _window_fr(*c["window"]), "listed": c["listed"], "picked": picked,
        "robots_disallowed": counts[articles.ROBOTS_DISALLOWED], "fetched": picked - counts[articles.ROBOTS_DISALLOWED],
        "http_error": counts[articles.HTTP_ERROR], "empty_or_paywall": counts[articles.EMPTY_OR_PAYWALL],
        "read": counts[articles.OK] + counts[articles.OFF_TOPIC] + counts[articles.DUPLICATE],
        "duplicate": counts[articles.DUPLICATE], "off_topic_regex": counts[articles.OFF_TOPIC],
        "not_fetched": counts.get(articles.NOT_FETCHED, 0), "sent_to_model": counts[articles.OK], "judged": 0, "judge_error": 0, "off_topic_model": 0, "off_topic": 0,
        "on_topic": 0, "ok": 0, "plus": 0, "zero": 0, "minus": 0,
    }  # fmt: skip
    return m


def build_signal(trend: Trend, c: dict, judgments: dict[str, dict | None]) -> tuple[Signal, list[dict]]:
    """Signal of one trend from its collected articles and the model's judgments (url -> judgment or None)."""
    m = _measures(c)
    details = []
    if c["status"] != "ok":
        m["error"] = c["error"]
        return _empty(trend, "GDELT n'a pas répondu : aucun article n'a pu être listé pour ce produit.",
                      "pas_de_donnees", m), details  # fmt: skip
    if c["listed"] == 0:
        return _empty(trend, f"GDELT ne trouve aucun article de presse en anglais sur ce produit {m['window_fr']}.",
                      "pas_de_donnees", m), details  # fmt: skip
    window_days = (m["window_start"], m["window_end"])
    kept = []
    for art in c["articles"]:
        d = {"url": art["url"], "domain": art["domain"], "date": art["date"], "title": article_title(art),
             "outcome": art["outcome"], "detail": art["page"].get("detail")}  # fmt: skip
        if art["outcome"] == articles.OK:
            j = judgments.get(art["url"])
            if j is None:
                m["judge_error"] += 1
                d["outcome"] = "judge_error"
            else:
                m["judged"] += 1
                d.update(on_topic=j["on_topic"], value=j["value"], quote=j["quote"], reason_fr=j["reason_fr"])
                if j["on_topic"]:
                    d["reliability"] = reliability(trend, art, j["quote"], window_days)
                    kept.append((art, j, d["reliability"]))
                else:
                    m["off_topic_model"] += 1
                    d["outcome"] = articles.OFF_TOPIC
        details.append(d)
    m["off_topic"] = m["off_topic_regex"] + m["off_topic_model"]
    m["on_topic"] = m["ok"] = len(kept)
    agg = aggregate([j["value"] for _, j, _ in kept])
    m.update(plus=agg["plus"], zero=agg["zero"], minus=agg["minus"], informative=agg["informative"],
             balance=agg["balance"])  # fmt: skip
    if m["read"] == 0:
        reason = (f"Sur {m['listed']} {_plural(m['listed'], 'article trouvé', 'articles trouvés')} par GDELT, "
                  f"aucune page n'a pu être lue "
                  f"({m['robots_disallowed']} refusées par le site, {m['http_error']} en erreur, "
                  f"{m['empty_or_paywall']} vides ou payantes).")  # fmt: skip
        return _empty(trend, reason, "pas_de_donnees", m), details
    if m["on_topic"] == 0:
        lead = "Le seul article lu" if m["read"] == 1 else f"Aucun des {m['read']} articles lus"
        reason = f"{lead} ne parle vraiment du produit (il n'y est cité qu'en passant ou pas du tout)."
        if m["read"] == 1:
            reason = reason.replace(" ne parle vraiment", " ne parle pas vraiment")
        return _empty(trend, reason, "trop_peu", m), details
    signal = Signal(trend.id, SOURCE, "content", agg["value"], agg["confidence"], agg["rule"], reasons_fr(m, agg), m)
    signal.evidence = _evidence(agg["value"], kept)
    return signal, details


def _evidence(value: int, kept: list[tuple[dict, dict, int]]) -> list[Evidence]:
    def ev(art, j, rel, status):
        return Evidence(title=article_title(art), source="GDELT", date=art["date"], reliability=rel, status=status,
                        url=art["url"], excerpt=j["quote"][:QUOTE_MAX] or None)  # fmt: skip

    def best(items):  # most reliable first, then most recent
        return sorted(items, key=lambda t: (t[2], t[0]["date"]), reverse=True)

    if value != 0:
        support = best([k for k in kept if k[1]["value"] == value])
        return [ev(*k, "Retenu") for k in support[:MAX_EVIDENCE]]
    plus = best([k for k in kept if k[1]["value"] == 1])
    minus = best([k for k in kept if k[1]["value"] == -1])
    mixed = [k for pair in zip(plus, minus) for k in pair] + plus[len(minus):] + minus[len(plus):]
    if not mixed:
        mixed = best(kept)[:2]
    return [ev(*k, "À confirmer") for k in mixed[:MAX_EVIDENCE]]


# ---------------------------------------------------------------- Entry point


NOT_READ_YET = "articles pas encore lus pour cette tendance"


def _not_read_yet(trend: Trend, c: dict, missing_judgments: int = 0) -> Signal:
    m = _measures(c)
    m.update(offline=True, listing_cached=c["status"] == "ok", pages_missing=m.get("not_fetched", 0),
             judgments_missing=missing_judgments)  # fmt: skip
    return _empty(trend, NOT_READ_YET, "pas_encore_lu", m)


def _compute_offline(trends: list[Trend]) -> tuple[list[Signal], dict]:
    """Only the cache: a trend is computed when its listing, all its picked pages and all the model's answers are
    there; otherwise its signal is empty (rule "pas_encore_lu")."""
    signals, all_details = [], {}
    for t in trends:
        c = articles.collect(t, REFERENCE_MONTH, offline=True)
        if c["status"] != "ok" or any(a["outcome"] == articles.NOT_FETCHED for a in c["articles"]):
            signals.append(_not_read_yet(t, c))
            continue
        judgments, missing = {}, 0
        for a in c["articles"]:
            if a["outcome"] == articles.OK:
                try:
                    judgments[a["url"]] = judge(t, a, offline=True)
                except NotJudgedYet:
                    missing += 1
        if missing:
            signals.append(_not_read_yet(t, c, missing))
            continue
        signal, details = build_signal(t, c, judgments)
        signal.measures["offline"] = True
        signals.append(signal)
        all_details[t.id] = details
    return signals, all_details


def compute_signals(trends: list[Trend], cutoff: str | None = None, offline: bool = False) -> list[Signal]:
    """One "gdelt_content" signal per trend (same order). With a cutoff: empty signals (not replayable).

    offline=True: never touches the network nor the model; only the cache (GDELT lists, pages, the model's answers)
    is read, and a trend without everything cached gets an empty signal (rule "pas_encore_lu").
    """
    global _LAST_STATS
    if cutoff:
        return [empty_signal(t.id, SOURCE, "les articles ne sont lisibles que sur les 3 derniers mois : pas de rejeu",
                             cutoff, "non_rejouable") for t in trends]  # fmt: skip
    if offline:
        signals, all_details = _compute_offline(trends)
        _LAST_STATS = _stats(signals)
        common.write_json(common.CACHE / RUN_DIR / "run_stats.json", _LAST_STATS)
        common.write_json(common.CACHE / RUN_DIR / "details.json", all_details)
        return signals
    # 1. Listing and reading first (network), for every trend
    collected = {t.id: articles.collect(t, REFERENCE_MONTH) for t in trends}
    # 2. The model judges the on-topic pages
    pending = [(t, a) for t in trends for a in collected[t.id]["articles"] if a["outcome"] == articles.OK]
    model_ok = True
    if any(not _judgment_cached(t, a) for t, a in pending):
        model_ok = wait_for_model()
    signals, all_details = [], {}
    for t in trends:
        c = collected[t.id]
        if not model_ok and any(a["outcome"] == articles.OK for a in c["articles"]):
            m = _measures(c)
            log.error("local model unavailable: %s not judged", t.id)
            signals.append(_empty(t, f"Le modèle local n'a pas répondu : les {m['sent_to_model']} articles lus "
                                     f"n'ont pas pu être jugés.", "modele_absent", m))  # fmt: skip
            continue
        todo = [a for a in c["articles"] if a["outcome"] == articles.OK]
        judgments = {}
        for i, a in enumerate(todo, 1):
            judgments[a["url"]] = judge(t, a)
            j = judgments[a["url"]]
            log.info("judge %s %d/%d %s -> %s", t.id, i, len(todo), a["domain"],
                     "error" if j is None else (j["value"] if j["on_topic"] else "off topic"))  # fmt: skip
        signal, details = build_signal(t, c, judgments)
        signals.append(signal)
        all_details[t.id] = details
    _LAST_STATS = _stats(signals)
    common.write_json(common.CACHE / RUN_DIR / "run_stats.json", _LAST_STATS)
    common.write_json(common.CACHE / RUN_DIR / "details.json", all_details)
    return signals


_STAT_KEYS = ["listed", "picked", "robots_disallowed", "fetched", "http_error", "empty_or_paywall", "read",
              "duplicate", "off_topic", "judged", "judge_error", "on_topic", "plus", "zero", "minus"]  # fmt: skip


def _stats(signals: list[Signal]) -> dict:
    per = {s.trend: {k: s.measures.get(k, 0) for k in _STAT_KEYS} | {"value": s.value, "confidence": s.confidence,
           "rule": s.rule} for s in signals}  # fmt: skip
    totals = {k: sum(p[k] for p in per.values()) for k in _STAT_KEYS}
    start, end = articles.window(REFERENCE_MONTH)
    return {"computed_at": time.strftime("%Y-%m-%dT%H:%M:%S"), "model": local_ai.MODEL,
            "window": {"start": _day(start), "end": _day(end)}, "totals": totals, "per_trend": per}  # fmt: skip


def run_stats() -> dict:
    """Statistics of the last run, for the screen's "Les coulisses": articles listed, fetched, read, judged.

    {"computed_at", "model", "window": {"start", "end"}, "totals": {listed, picked, robots_disallowed, fetched,
    http_error, empty_or_paywall, read, duplicate, off_topic, judged, judge_error, on_topic, plus, zero, minus},
    "per_trend": {trend id: same keys + value, confidence, rule}}. {} when the brick never ran.
    """
    if _LAST_STATS:
        return _LAST_STATS
    p = common.CACHE / RUN_DIR / "run_stats.json"
    return common.read_json(p) if p.exists() else {}


if __name__ == "__main__":
    import sys

    from ..contract import TREND_BY_ID, TRENDS

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    args = [a for a in sys.argv[1:] if a != "--offline"]  # --offline: cache only, no network, no model
    chosen = [TREND_BY_ID[x] for x in args] or TRENDS
    sigs = compute_signals(chosen, offline="--offline" in sys.argv)
    print(f"\n{'trend':15} {'listed':>6} {'read':>5} {'on':>4} {'+1':>3} {'0':>3} {'-1':>3} {'value':>5} {'conf':>5}  rule")
    for s in sigs:
        m = s.measures
        print(f"{s.trend:15} {m.get('listed', 0):>6} {m.get('read', 0):>5} {m.get('on_topic', 0):>4} "
              f"{m.get('plus', 0):>3} {m.get('zero', 0):>3} {m.get('minus', 0):>3} {s.value:>5} {s.confidence:>5}  {s.rule}")  # fmt: skip
    for s in sigs:
        print(f"\n[{s.trend}] " + " ".join(s.reasons))
        for e in s.evidence:
            print(f"  - {e.status} {e.date} {e.reliability} {e.title[:70]} | {(e.excerpt or '')[:120]}")
