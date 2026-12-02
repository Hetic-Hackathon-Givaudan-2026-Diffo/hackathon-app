"""YouTube comments brick: two "content" signals per trend, from Jae-heun's judged comments.

- youtube_vocabulary: share of comments that qwen3:8b judged as "lasting adoption" (verdict 1: habit, repeat
  purchase, recipe know-how...). Rule D of Jae-heun's prompt sends every bare reaction to "buzz" (verdict 0), so the
  share is low everywhere: we never vote by majority, we compare the share to two thresholds.
- youtube_negative: share of comments with a negative sentiment (gross-out, overrated, never again). A high share is
  a buzz sign; a very low share is a mild sign of lasting adoption.

The judgments come as they are from data/youtube_jugements/ (Jae-heun's notebook, qwen3:8b): the model is never
re-run here. See docs/data/pipeline/commentaires-youtube.md (French, for the team) and docs/data/pipeline/contrat.md (the reference).

Run from ia/:  ../.venv/bin/python -m pipeline.signals.youtube_comments [--cutoff AAAA-MM | --all]
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import logging
import math
import re
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from fractions import Fraction
from pathlib import Path

from .. import common
from ..contract import DISPLAY_SOURCE, SOURCE_FAMILY, TRENDS, WEIGHTS, Evidence, Signal, Trend

log = logging.getLogger(__name__)

SOURCE_VOCABULARY = "youtube_vocabulary"
SOURCE_NEGATIVE = "youtube_negative"
JUDGMENTS_DIR = "youtube_jugements"  # under common.DATA, read at call time (tests point DATA elsewhere)
FILE_SUFFIX = "_yt_comments_verdicts.csv"

# ---------------------------------------------------------------- Settings (explained in docs/data/pipeline/commentaires-youtube.md)

MIN_COMMENTS = 30  # below this many judged comments, the signal says nothing (value 0, confidence 0)
FULL_SAMPLE = 150  # judged comments needed for a full "sample size" factor (the biggest sample has 147)

# Vocabulary: share of verdict 1. Exact fractions, so that 3 comments out of 100 is exactly "3 %".
VOCAB_DURABLE_MIN = Fraction(3, 100)  # share >= 3 %   -> +1
VOCAB_BUZZ_MAX = Fraction(15, 1000)  # share <= 1.5 % -> -1
VOCAB_CAP = 0.7  # highest confidence this signal can reach
VOCAB_FULL_MARGIN = 3  # comments to re-judge before the value changes, for a full margin (2 x noise near 3 %)

# Negative sentiment: share of "negative".
NEG_BUZZ_MIN = Fraction(35, 100)  # share >= 35 % -> -1
NEG_DURABLE_MAX = Fraction(15, 100)  # share <= 15 % -> +1
NEG_CAP = 0.6
NEG_FULL_MARGIN = 10  # about 2 x random noise for 100 comments around 35 % (the noise is near 5 comments)

MAX_QUOTES = 3
MAX_EXCERPT = 280
SHORT_QUOTE = 200  # quotes up to this length are preferred

# ---------------------------------------------------------------- Quote selection (deterministic)

URL_RE = re.compile(r"https?://|www\.", re.I)
MENTION_RE = re.compile(r"@\w")
# Crude, violent or bathroom words: such a comment is never shown on the screen.
UNSHOWABLE_RE = re.compile(
    r"f+u+c+k|f\*|\bf[ck]+in|\bfk|\bfck|\bshi+t|\bshi\b|\bass\b|\basses\b|asshole|bitch|\bdamn|\btf\b|\bwtf\b|slut|"
    r"\bdick|motherf|\bcrap|\bbs\b|\bkill|k!ll|murder|\bdie[sd]?\b|\bdying\b|\bdeath\b|\bdead\b|suicide|off myself|"
    r"diarrh|vomit|booty|\bpoop|\bpee\b|toilet|ambulance|hospital",
    re.I,
)
LATIN_WORD_RE = re.compile(r"[A-Za-z]{2,}")

HABIT_CUES = re.compile(  # Rule B of Jae-heun's prompt: habit, repeat purchase, know-how, preference, roots
    r"every ?day|daily|every (morning|week|night|time)|\balways\b|favou?rite|\bfav\b|go-?to|staple|routine|"
    r"recipe|\bmake\b|\bmade\b|\bmaking\b|homemade|\badd\b|\bput\b|\byears?\b|childhood|grew up|\bbuy\b|"
    r"bought|\border\b|still eat|of choice|never go back|method|grandma|my mo(m|ther)|since \d{4}",
    re.I,
)
BUZZ_CUES = re.compile(  # Rules C and D: first try, curiosity, virality, hype, meme, bare reaction
    r"\btr(y|ied|ying)\b|first time|viral|tik ?tok|hype|overrated|\btrend|meme|never again|wanna|want to|"
    r"need to try|where can|what does|taste like|challenge|\bfake\b|looks? (so )?(good|delicious|gross)|curious",
    re.I,
)
NEGATIVE_CUES = re.compile(
    r"gross|disgust|\bew+\b|yuck|trash|garbage|mou?ld|too sweet|\bbad\b|worst|\bhate|overrated|\bfake\b|wast|"
    r"poison|diabetes|never again|not (that )?good|horrible|terrible|rip ?off|scam|healthy|calories|heart attack|"
    r"slop|plastic|\bmid\b",
    re.I,
)
POSITIVE_CUES = re.compile(
    r"\blove|delicious|favou?rite|\bbest\b|tasty|\bgood\b|amazing|perfect|\byum|flavou?r|nutty|refreshing",
    re.I,
)
GENERIC_WORDS = {"drink"}  # product words too generic to say a comment names the product


@dataclass(frozen=True)
class Comment:
    text: str
    day: str  # AAAA-MM-JJ
    verdict: int  # 1 lasting adoption, 0 buzz
    sentiment: str  # positive / neutral / negative


@dataclass
class Loaded:
    comments: list[Comment]  # judged comments of the trend, dated up to the visible month only
    n_unusable: int  # visible or undated rows without a usable judgment (empty verdict, -1 off-topic leftover, bad date)
    file: str


# ---------------------------------------------------------------- Reading


def _norm(name: str) -> str:
    """'Hot honey', 'hot-honey', 'hot_honey' -> 'hot_honey'."""
    return re.sub(r"[\s\-_]+", "_", str(name).strip().lower())


def _find_file(youtube_key: str) -> Path | None:
    folder = common.DATA / JUDGMENTS_DIR
    direct = folder / f"{youtube_key}{FILE_SUFFIX}"
    if direct.exists():
        return direct
    if not folder.is_dir():
        return None
    wanted = _norm(youtube_key)
    for path in sorted(folder.glob(f"*{FILE_SUFFIX}")):
        if _norm(path.name[: -len(FILE_SUFFIX)]) == wanted:
            return path
    return None


def _parse_verdict(raw: str | None) -> int | None:
    try:
        v = int(float(str(raw).strip()))
    except (TypeError, ValueError):
        return None
    return v if v in (0, 1) else None  # -1 = off-topic left in the file: not a judgment on the product


def _parse_day(raw: str | None) -> str | None:
    text = str(raw or "").strip()
    try:
        return dt.date.fromisoformat(text[:10]).isoformat()
    except ValueError:
        return None


def _load(trend: Trend, visible: str) -> Loaded | None:
    """The trend's judged comments dated up to `visible` ('AAAA-MM'): nothing later is kept, not even counted."""
    path = _find_file(trend.youtube_key)
    if path is None:
        return None
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    key = _norm(trend.youtube_key)
    mine = [r for r in rows if _norm(r.get("product") or "") in (key, "")]
    if rows and not mine:  # the file is per product: a different spelling must not empty it
        log.warning("%s: no row has product %r, all %d rows kept", path.name, trend.youtube_key, len(rows))
        mine = rows
    comments, unusable = [], 0
    for r in mine:
        verdict = _parse_verdict(r.get("verdict"))
        day = _parse_day(r.get("date"))
        sentiment = str(r.get("sentiment") or "").strip().lower()
        text = str(r.get("text") or "")
        if day is not None and not common.month_le(day, visible):
            continue  # after the decision date (or the reference month): never read
        if verdict is None or day is None or sentiment not in ("positive", "neutral", "negative") or not text.strip():
            unusable += 1
            continue
        comments.append(Comment(text, day, verdict, sentiment))
    return Loaded(comments, unusable, path.name)


# ---------------------------------------------------------------- Thresholds and confidence


@dataclass
class Decision:
    value: int
    margin: int  # comments whose judgment would have to change for the value to change
    confidence: float


def _decide(k: int, n: int, upper: Fraction, lower: Fraction, above: int, below: int,
            cap: float, full_margin: int) -> Decision:  # fmt: skip
    """share = k / n. share >= upper -> `above`; share <= lower -> `below`; else 0.

    The margin counts how many of the n comments would have to be judged the other way (n fixed) for the value to
    change. Confidence = cap x sample factor x margin factor, both factors from 0 to 1.
    """
    share = Fraction(k, n)
    k_upper = math.ceil(upper * n)  # smallest count that reaches the upper threshold
    k_lower = math.floor(lower * n)  # largest count whose share is still at or under the lower threshold
    if share >= upper:
        value, margin = above, k - k_upper + 1
    elif share <= lower:
        value, margin = below, k_lower - k + 1
    else:
        to_upper = k_upper - k if k_upper <= n else math.inf
        to_lower = k - k_lower if k_lower >= 0 else math.inf
        value, margin = 0, int(min(to_upper, to_lower))
    sample_factor = min(1.0, math.sqrt(n / FULL_SAMPLE))
    margin_factor = min(1.0, margin / full_margin)
    return Decision(value, margin, round(cap * sample_factor * margin_factor, 2))


# ---------------------------------------------------------------- French texts

MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre",
             "novembre", "décembre"]  # fmt: skip


def _month_fr(month: str) -> str:
    """'2025-12' -> 'décembre 2025'."""
    return f"{MONTHS_FR[int(month[5:7]) - 1]} {month[:4]}"


def _pct(share: Fraction) -> str:
    """5/70 -> '7,1 %', 3/100 -> '3 %', 1/80 -> '1,3 %' (half up, as people round; French decimal comma)."""
    percent = Fraction(share) * 100
    value = (Decimal(percent.numerator) / Decimal(percent.denominator)).quantize(Decimal("0.1"), ROUND_HALF_UP)
    if value == value.to_integral_value():
        return f"{int(value)} %"
    return f"{value}".replace(".", ",") + " %"


def _share_text(share: Fraction, *thresholds: Fraction) -> str:
    """'7,1 %', or 'un peu plus de 1,5 %' when the rounded share would read as a threshold it is not."""
    text = _pct(share)
    for threshold in thresholds:
        if share != threshold and text == _pct(threshold):
            return ("un peu plus de " if share > threshold else "un peu moins de ") + text
    return text


def _margin_sentence(margin: int) -> str:
    """How many comments would have to be judged the other way for the value to change (n fixed)."""
    if margin <= 1:
        return "Signal fragile : il suffirait qu'un seul commentaire soit jugé autrement pour que la valeur change."
    if margin == 2:
        return "Signal fragile : il suffirait que 2 commentaires soient jugés autrement pour que la valeur change."
    return f"Il faudrait que {margin} commentaires soient jugés autrement pour que la valeur change."


def _read_scope(cutoff: str | None) -> str:
    return f" jusqu'à {_month_fr(cutoff)}" if cutoff else ""


# ---------------------------------------------------------------- Quotes


def _product_words(trend: Trend) -> list[str]:
    words = set(re.findall(r"[a-z]{4,}", f"{trend.name} {trend.youtube_key}".lower().replace("_", " ")))
    return sorted(words - GENERIC_WORDS)


def _showable(text: str) -> bool:
    if URL_RE.search(text) or MENTION_RE.search(text) or UNSHOWABLE_RE.search(text):
        return False
    if len(LATIN_WORD_RE.findall(text)) < 3:  # emoji-only, a single word, or a script the screen readers cannot read
        return False
    letters = [c for c in text if c.isalpha()]
    latin = [c for c in letters if c.isascii()]
    return len(latin) >= 0.8 * len(letters)


def _excerpt(text: str) -> str:
    """The comment itself (trimmed), or its beginning cut at a sentence or word end: always a verbatim substring."""
    text = text.strip()
    if len(text) <= MAX_EXCERPT:
        return text
    head = text[:MAX_EXCERPT]
    ends = [m.end() for m in re.finditer(r"[.!?](\s|$)", head)]
    if ends and ends[-1] >= 60:
        return head[: ends[-1]].rstrip()
    space = head.rfind(" ")
    return head[:space].rstrip() if space >= 60 else head.rstrip()


def _pick(comments: list[Comment], keep, cues: re.Pattern, trend: Trend, prefer=None, limit: int = MAX_QUOTES,
          exclude: set[str] | None = None) -> list[Comment]:  # fmt: skip
    """Rank the comments that pass `keep`, best first, with no randomness.

    Order: has a cue of the wanted kind, `prefer` (optional), names the product, one line, short, more cues,
    most recent, then alphabetical (ties).
    """
    words = _product_words(trend)
    seen = set(exclude or ())
    ranked = []
    for c in comments:
        text = c.text.strip()
        norm = re.sub(r"\s+", " ", text.lower())
        if not keep(c) or norm in seen or not _showable(text):
            continue
        seen.add(norm)
        hits = len(cues.findall(text))
        names_product = any(w in norm for w in words)
        key = (
            -int(hits > 0),
            -int(bool(prefer and prefer(c))),
            -int(names_product),
            int("\n" in text),
            int(len(text) > SHORT_QUOTE),
            -hits,
            -dt.date.fromisoformat(c.day).toordinal(),
            text,
        )
        ranked.append((key, c))
    ranked.sort(key=lambda item: item[0])
    return [c for _, c in ranked[:limit]]


def _evidence(c: Comment, title: str, confidence: float, supports: bool) -> Evidence:
    return Evidence(
        title=title,
        source=DISPLAY_SOURCE["youtube"],
        date=c.day,
        reliability=round(confidence * 100),
        status="Retenu" if supports else "À confirmer",
        url=None,
        excerpt=_excerpt(c.text),
    )


# ---------------------------------------------------------------- Signals


def _too_few(trend: Trend, source: str, n: int, loaded: Loaded | None, cutoff: str | None, visible: str) -> Signal:
    first = min((c.day for c in loaded.comments), default=None) if loaded else None
    if loaded is None:
        reason, rule = "Pas de commentaires YouTube jugés pour ce produit.", "pas_de_donnees"
    elif n == 0:
        rule = "pas_de_donnees"
        reason = f"Aucun commentaire YouTube jugé{_read_scope(cutoff) or ' pour ce produit'}."
    else:
        rule = "trop_peu"
        reason = (f"Seulement {n} commentaire{'s' if n > 1 else ''} YouTube jugé{'s' if n > 1 else ''}"
                  f"{_read_scope(cutoff)} : il en faut au moins {MIN_COMMENTS} pour conclure.")  # fmt: skip
    measures = {"n": n, "min_comments": MIN_COMMENTS, "visible_until": visible, "first_date": first,
                "n_unusable": loaded.n_unusable if loaded else 0, "file": loaded.file if loaded else None}  # fmt: skip
    return Signal(trend.id, source, SOURCE_FAMILY[source], 0, 0.0, rule, [reason], measures, [], None, cutoff)


def _vocabulary(trend: Trend, comments: list[Comment], common_measures: dict, cutoff: str | None) -> Signal:
    n = len(comments)
    k = sum(c.verdict == 1 for c in comments)
    d = _decide(k, n, VOCAB_DURABLE_MIN, VOCAB_BUZZ_MAX, above=1, below=-1, cap=VOCAB_CAP,
                full_margin=VOCAB_FULL_MARGIN)  # fmt: skip
    share = Fraction(k, n)
    head = (f"{_share_text(share, VOCAB_DURABLE_MIN, VOCAB_BUZZ_MAX)} des commentaires décrivent une habitude, "
            f"une recette ou un rachat "
            f"({k} sur {n} commentaires lus{_read_scope(cutoff)})")  # fmt: skip
    if d.value == 1:
        rule = "vocabulaire_durable"
        head += f" : c'est au moins {_pct(VOCAB_DURABLE_MIN)}, signe de tendance durable."
    elif d.value == -1:
        rule = "vocabulaire_buzz"
        head += (f" : c'est au plus {_pct(VOCAB_BUZZ_MAX)}, presque tous découvrent le produit, se demandent ce "
                 f"qu'il vaut ou réagissent en passant, signe de buzz.")  # fmt: skip
    else:
        rule = "vocabulaire_entre_deux"
        head += f" : entre {_pct(VOCAB_BUZZ_MAX)} et {_pct(VOCAB_DURABLE_MIN)}, on ne conclut pas."
    reasons = [
        head[0].upper() + head[1:],
        _margin_sentence(d.margin),
        "Chaque commentaire a été jugé par l'IA locale qwen3:8b selon la méthode de Jae-heun : une simple "
        "réaction (« j'adore », « ça a l'air bon ») compte comme buzz, d'où des parts basses pour tous les produits.",
    ]
    habit = lambda c: c.verdict == 1  # noqa: E731
    buzz = lambda c: c.verdict == 0  # noqa: E731
    name = trend.name
    if d.value == 1:
        picks = [(c, f"Commentaire YouTube sur {name} : une habitude ou une recette", True)
                 for c in _pick(comments, habit, HABIT_CUES, trend)]  # fmt: skip
    elif d.value == -1:
        picks = [(c, f"Commentaire YouTube sur {name} : une réaction de passage", True)
                 for c in _pick(comments, buzz, BUZZ_CUES, trend)]  # fmt: skip
    else:
        lasting = _pick(comments, habit, HABIT_CUES, trend, limit=2)
        passing = _pick(comments, buzz, BUZZ_CUES, trend, limit=MAX_QUOTES - len(lasting))
        picks = [(c, f"Commentaire YouTube sur {name} : une habitude ou une recette", False) for c in lasting]
        picks += [(c, f"Commentaire YouTube sur {name} : une réaction de passage", False) for c in passing]
    measures = {
        **common_measures,
        "n_trend": k,
        "share_trend": round(float(share), 4),
        "threshold_durable": float(VOCAB_DURABLE_MIN),
        "threshold_buzz": float(VOCAB_BUZZ_MAX),
        "margin_comments": d.margin,
        "confidence_cap": VOCAB_CAP,
    }
    evidence = [_evidence(c, title, d.confidence, supports) for c, title, supports in picks]
    return Signal(trend.id, SOURCE_VOCABULARY, SOURCE_FAMILY[SOURCE_VOCABULARY], d.value, d.confidence, rule,
                  reasons, measures, evidence, None, cutoff)  # fmt: skip


def _negative(trend: Trend, comments: list[Comment], common_measures: dict, cutoff: str | None) -> Signal:
    n = len(comments)
    k = sum(c.sentiment == "negative" for c in comments)
    d = _decide(k, n, NEG_BUZZ_MIN, NEG_DURABLE_MAX, above=-1, below=1, cap=NEG_CAP, full_margin=NEG_FULL_MARGIN)
    share = Fraction(k, n)
    head = (f"{_share_text(share, NEG_BUZZ_MIN, NEG_DURABLE_MAX)} des commentaires sont négatifs "
            f"({k} sur {n} commentaires lus{_read_scope(cutoff)})")  # fmt: skip
    if d.value == -1:
        rule = "tres_negatif"
        head += (f" : c'est au moins {_pct(NEG_BUZZ_MIN)}, signe de buzz (dégoût, déception, "
                 f"« pas à la hauteur »).")  # fmt: skip
    elif d.value == 1:
        rule = "peu_negatif"
        head += f" : c'est au plus {_pct(NEG_DURABLE_MAX)}, léger signe de tendance durable."
    else:
        rule = "negatif_moyen"
        head += f" : entre {_pct(NEG_DURABLE_MAX)} et {_pct(NEG_BUZZ_MIN)}, on ne conclut pas."
    weight = f"{WEIGHTS[SOURCE_NEGATIVE]:.2f}".replace(".", ",")
    reasons = [
        head[0].upper() + head[1:],
        _margin_sentence(d.margin),
        "Dans la méthode de Jae-heun, le ressenti ne décide pas si un commentaire montre une habitude ou un buzz : "
        f"ce signal est donc séparé du vocabulaire et ne pèse que {weight} dans le verdict.",
    ]
    negative = lambda c: c.sentiment == "negative"  # noqa: E731
    positive = lambda c: c.sentiment == "positive"  # noqa: E731
    lasting = lambda c: c.verdict == 1  # noqa: E731
    name = trend.name
    if d.value == -1:
        picks = [(c, f"Commentaire YouTube négatif sur {name}", True)
                 for c in _pick(comments, negative, NEGATIVE_CUES, trend)]  # fmt: skip
    elif d.value == 1:
        picks = [(c, f"Commentaire YouTube positif sur {name}", True)
                 for c in _pick(comments, positive, POSITIVE_CUES, trend, prefer=lasting)]  # fmt: skip
    else:
        neg = _pick(comments, negative, NEGATIVE_CUES, trend, limit=1)
        pos = _pick(comments, positive, POSITIVE_CUES, trend, prefer=lasting, limit=1)
        picks = [(c, f"Commentaire YouTube négatif sur {name}", False) for c in neg]
        picks += [(c, f"Commentaire YouTube positif sur {name}", False) for c in pos]
    measures = {
        **common_measures,
        "n_negative": k,
        "share_negative": round(float(share), 4),
        "threshold_buzz": float(NEG_BUZZ_MIN),
        "threshold_durable": float(NEG_DURABLE_MAX),
        "margin_comments": d.margin,
        "confidence_cap": NEG_CAP,
    }
    evidence = [_evidence(c, title, d.confidence, supports) for c, title, supports in picks]
    return Signal(trend.id, SOURCE_NEGATIVE, SOURCE_FAMILY[SOURCE_NEGATIVE], d.value, d.confidence, rule,
                  reasons, measures, evidence, None, cutoff)  # fmt: skip


def _check_cutoff(cutoff: str | None) -> str | None:
    if cutoff is None:
        return None
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", str(cutoff)[:7]):
        raise ValueError(f"cutoff must look like 'AAAA-MM', got {cutoff!r}")
    return str(cutoff)[:7]


def compute_signals(trends: list[Trend], cutoff: str | None = None) -> list[Signal]:
    """Two signals per trend, in the trends' order: youtube_vocabulary then youtube_negative.

    With a cutoff ('AAAA-MM'), only the comments dated up to that month (included) are read.
    """
    cutoff = _check_cutoff(cutoff)
    visible = common.visible_until(cutoff)
    signals: list[Signal] = []
    for trend in trends:
        loaded = _load(trend, visible)
        comments = loaded.comments if loaded else []
        n = len(comments)
        if n < MIN_COMMENTS:
            if loaded is None:
                log.warning("%s: no judged comments file for %r", trend.id, trend.youtube_key)
            signals.append(_too_few(trend, SOURCE_VOCABULARY, n, loaded, cutoff, visible))
            signals.append(_too_few(trend, SOURCE_NEGATIVE, n, loaded, cutoff, visible))
            continue
        days = sorted(c.day for c in comments)
        common_measures = {
            "n": n,
            "n_unusable": loaded.n_unusable,
            "first_date": days[0],
            "last_date": days[-1],
            "visible_until": visible,
            "min_comments": MIN_COMMENTS,
            "file": loaded.file,
        }
        signals.append(_vocabulary(trend, comments, common_measures, cutoff))
        signals.append(_negative(trend, comments, common_measures, cutoff))
    return signals


# ---------------------------------------------------------------- Command line (a readable table, no file written)

DECISION_DATES = ["2024-06", "2024-12", "2025-06", "2025-12"]
SIGN = {1: "+1", 0: " 0", -1: "-1"}


def _table(cutoff: str | None) -> str:
    signals = compute_signals(TRENDS, cutoff)
    by = {(s.trend, s.source): s for s in signals}
    lines = [f"cutoff = {cutoff or 'none (until ' + common.visible_until(None) + ')'}",
             f"{'trend':<14} {'n':>4}  {'trend%':>6} {'vocab':>5} {'conf':>5}   {'neg%':>5} {'neg':>4} {'conf':>5}"]  # fmt: skip
    for t in TRENDS:
        v, g = by[(t.id, SOURCE_VOCABULARY)], by[(t.id, SOURCE_NEGATIVE)]
        n = v.measures.get("n", 0)
        st = v.measures.get("share_trend")
        sn = g.measures.get("share_negative")
        lines.append(
            f"{t.id:<14} {n:>4}  {'' if st is None else f'{st:.1%}':>6} {SIGN[v.value]:>5} {v.confidence:>5.2f}"
            f"   {'' if sn is None else f'{sn:.0%}':>5} {SIGN[g.value]:>4} {g.confidence:>5.2f}"
        )
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="YouTube comments signals (youtube_vocabulary, youtube_negative)")
    parser.add_argument("--cutoff", help="decision date AAAA-MM (default: none)")
    parser.add_argument("--all", action="store_true", help="no cutoff, then every decision date of the contract")
    args = parser.parse_args()
    cutoffs = [None, *DECISION_DATES] if args.all else [args.cutoff]
    print("\n\n".join(_table(c) for c in cutoffs))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    main()
