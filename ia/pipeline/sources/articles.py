"""Live press articles for the "gdelt_content" brick (the only brick allowed to use the network).

Chain, for one trend:
1. GDELT DOC 2.0 API (mode artlist): the English articles of the last 3 months that match the trend's query.
2. Pick up to 20 of them (no duplicate titles, at most 3 per site, English first).
3. Read each page politely: robots.txt checked first (and the TDM reservation tag), one request per second per
   site at most, a clear User-Agent, 15 s timeout; trafilatura extracts the main text, title and date.

Every network answer is cached on disk under cache/gdelt_content/ (GDELT answers, robots.txt, extracted page text),
so a rerun never asks again. Raw HTML is never stored: only the extracted text (capped) and its metadata.

Never use the "gdelt_articles.json" file of Jae-heun's personal repo: it is simulated (invented sites).
"""

from __future__ import annotations

import calendar
import json
import logging
import re
import time
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import requests

from ..common import cache_get, cache_key, cache_put
from ..contract import REFERENCE_MONTH, Trend

log = logging.getLogger(__name__)

# ---------------------------------------------------------------- Settings

USER_AGENT = "G18-veille-etudiante/0.1 (projet etudiant HETIC)"
API_URL = "https://api.gdeltproject.org/api/v2/doc/doc"
WINDOW_MONTHS = 3  # the DOC API only covers a rolling window of about 3 months
MAX_RECORDS = 75
SORT = "hybridrel"
LANGUAGE_FILTER = "sourcelang:english"

API_SPACING_S = 20.0  # GDELT asks for one request every 5 s and blocks hard: we keep a wide margin
API_RETRY_PAUSES_S = [45, 90, 180, 360, 720]  # pauses between tries on a non-JSON answer: 6 tries in total

PICK_PER_TREND = 20
MAX_PER_DOMAIN = 3

PAGE_TIMEOUT_S = 15
HOST_MIN_INTERVAL_S = 1.0  # at most one request per second per site
MAX_CRAWL_DELAY_S = 60.0  # a robots.txt Crawl-delay above this is read as "do not crawl"
MAX_REDIRECTS = 5
MAX_BODY_BYTES = 4_000_000
MAX_TEXT_CHARS = 20_000  # cap of the stored extracted text
MIN_TEXT_CHARS = 400  # below this, the page is empty, a teaser or behind a paywall

NS_ARTLIST = "gdelt_content/artlist"
NS_PAGES = "gdelt_content/pages"
NS_ROBOTS = "gdelt_content/robots"

# Page outcomes (one per picked article)
OK = "ok"
ROBOTS_DISALLOWED = "robots_disallowed"
HTTP_ERROR = "http_error"
EMPTY_OR_PAYWALL = "empty_or_paywall"
OFF_TOPIC = "off_topic"
DUPLICATE = "duplicate"  # same story as a page already read for this trend (syndicated copy)
NOT_FETCHED = "not_fetched"  # offline mode only: the page is not in the cache yet


class GdeltError(RuntimeError):
    pass


# ---------------------------------------------------------------- Low-level network (patched by the tests)


def _sleep(seconds: float) -> None:
    if seconds > 0:
        time.sleep(seconds)


def _api_get(params: dict) -> tuple[int, str]:
    """One live call to the GDELT DOC API: (HTTP status, body text)."""
    r = requests.get(API_URL, params=params, headers={"User-Agent": USER_AGENT}, timeout=60)
    return r.status_code, r.text


def _http_get(url: str) -> dict:
    """One live GET without following redirects: {status, headers (lowercase keys), body (bytes, capped), url}."""
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        "Accept-Language": "en;q=1.0",
    }
    with requests.get(url, headers=headers, timeout=PAGE_TIMEOUT_S, allow_redirects=False, stream=True) as r:
        body = b""
        if r.status_code == 200:
            chunks, size = [], 0
            for chunk in r.iter_content(chunk_size=65536):
                chunks.append(chunk)
                size += len(chunk)
                if size >= MAX_BODY_BYTES:
                    break
            body = b"".join(chunks)
        return {"status": r.status_code, "headers": {k.lower(): v for k, v in r.headers.items()}, "body": body,
                "url": url}  # fmt: skip


# ---------------------------------------------------------------- GDELT listing

_last_api_call = 0.0


def window(reference_month: str = REFERENCE_MONTH, months: int = WINDOW_MONTHS) -> tuple[str, str]:
    """The last `months` months ending at the end of `reference_month`, as GDELT datetimes (YYYYMMDDHHMMSS)."""
    year, month = int(reference_month[:4]), int(reference_month[5:7])
    last_day = calendar.monthrange(year, month)[1]
    end = f"{year:04d}{month:02d}{last_day:02d}235959"
    m = year * 12 + (month - 1) - (months - 1)
    start = f"{m // 12:04d}{m % 12 + 1:02d}01000000"
    return start, end


def api_params(trend: Trend, reference_month: str = REFERENCE_MONTH) -> dict:
    start, end = window(reference_month)
    return {
        "query": f"{trend.gdelt_query} {LANGUAGE_FILTER}",
        "mode": "artlist",
        "format": "json",
        "maxrecords": str(MAX_RECORDS),
        "sort": SORT,
        "startdatetime": start,
        "enddatetime": end,
    }


def _parse_api_answer(status: int, text: str) -> dict | None:
    """The JSON object of a GDELT answer, or None when the answer is not JSON (rate limit, error page)."""
    if status != 200:
        return None
    body = (text or "").strip()
    if not body.startswith("{"):
        return None
    try:
        obj = json.loads(body, strict=False)  # GDELT titles sometimes hold raw control characters
    except json.JSONDecodeError:
        return None
    return obj if isinstance(obj, dict) else None


def list_articles(trend: Trend, reference_month: str = REFERENCE_MONTH) -> dict:
    """GDELT's article list for the trend: {"params", "articles", "from_cache"}. Raises GdeltError after 6 tries."""
    global _last_api_call
    params = api_params(trend, reference_month)
    key = cache_key("artlist", params)
    hit = cache_get(NS_ARTLIST, key)
    if hit is not None:
        return {"params": params, "articles": hit["answer"].get("articles", []), "from_cache": True}
    last_text = ""
    for attempt in range(len(API_RETRY_PAUSES_S) + 1):
        if attempt > 0:
            pause = API_RETRY_PAUSES_S[attempt - 1]
            log.warning("GDELT answer was not JSON (%r): pause %d s before try %d", last_text[:120], pause, attempt + 1)
            _sleep(pause)
        wait = API_SPACING_S - (time.monotonic() - _last_api_call)
        _sleep(wait)
        try:
            status, text = _api_get(params)
        except requests.RequestException as e:
            status, text = 0, f"network error: {e}"
        finally:
            _last_api_call = time.monotonic()
        obj = _parse_api_answer(status, text)
        if obj is not None:
            cache_put(NS_ARTLIST, key, {"params": params, "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                                        "answer": obj})  # fmt: skip
            log.info("GDELT %s: %d articles listed", trend.id, len(obj.get("articles", [])))
            return {"params": params, "articles": obj.get("articles", []), "from_cache": False}
        last_text = f"HTTP {status}: {text}"
    raise GdeltError(f"GDELT gave no JSON answer after {len(API_RETRY_PAUSES_S) + 1} tries: {last_text[:200]}")


# ---------------------------------------------------------------- Picking


def normalize_title(title: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", (title or "").lower())).strip()


def title_key(title: str) -> str:
    """Normalized title without a trailing "| Site name" (sister sites republish one story under their own name)."""
    head = re.split(r"\s+\|\s+", title or "")[0]
    return normalize_title(head if len(head) >= 20 else title)


def domain_of(article: dict) -> str:
    d = (article.get("domain") or urlparse(article.get("url", "")).netloc or "").lower()
    return d[4:] if d.startswith("www.") else d


_SECOND_LEVEL = {"co", "com", "org", "net", "gov", "ac", "edu", "ne", "or", "go"}


def site_of(domain: str) -> str:
    """Registrable site of a host: 'krab.iheart.com' -> 'iheart.com', 'news.bbc.co.uk' -> 'bbc.co.uk'."""
    labels = [x for x in domain.lower().split(".") if x]
    if len(labels) >= 3 and len(labels[-1]) == 2 and labels[-2] in _SECOND_LEVEL:
        return ".".join(labels[-3:])
    return ".".join(labels[-2:])


def pick_articles(articles: list[dict], n: int = PICK_PER_TREND, per_domain: int = MAX_PER_DOMAIN) -> list[dict]:
    """Up to n articles: no duplicate title, URL or URL path, at most `per_domain` per site (subdomains grouped),
    English first, GDELT order kept."""
    ordered = sorted(enumerate(articles), key=lambda ia: (str(ia[1].get("language", "")).lower() != "english", ia[0]))
    seen_titles, seen_urls, seen_paths, per_site, out = set(), set(), set(), {}, []
    for _, a in ordered:
        url = (a.get("url") or "").strip()
        if not url.startswith(("http://", "https://")) or url in seen_urls:
            continue
        path = urlparse(url).path.rstrip("/")
        if len(path) >= 30 and path in seen_paths:  # the same page served by a sister site
            continue
        t = title_key(a.get("title", ""))
        if t and t in seen_titles:
            continue
        site = site_of(domain_of(a))
        if per_site.get(site, 0) >= per_domain:
            continue
        seen_urls.add(url)
        if len(path) >= 30:
            seen_paths.add(path)
        if t:
            seen_titles.add(t)
        per_site[site] = per_site.get(site, 0) + 1
        out.append(a)
        if len(out) >= n:
            break
    return out


def seen_date(seendate: str) -> str:
    """GDELT '20261014T153000Z' -> '2026-10-14' ('' when unreadable)."""
    m = re.match(r"(\d{4})(\d{2})(\d{2})", seendate or "")
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if m else ""


# ---------------------------------------------------------------- Politeness: robots.txt and per-site pace

_host_last: dict[str, float] = {}
_robots_mem: dict[str, dict] = {}


def _origin(url: str) -> str:
    p = urlparse(url)
    return f"{p.scheme}://{p.netloc.lower()}"


def _throttle(host: str, interval: float = HOST_MIN_INTERVAL_S) -> None:
    wait = interval - (time.monotonic() - _host_last.get(host, 0.0))
    _sleep(wait)
    _host_last[host] = time.monotonic()


def _robots_record(origin: str) -> dict:
    """robots.txt of a site: {"status", "text"} from the cache, or fetched once (redirects followed)."""
    if origin in _robots_mem:
        return _robots_mem[origin]
    key = cache_key("robots", origin)
    rec = cache_get(NS_ROBOTS, key)
    if rec is None:
        url, status, text = origin + "/robots.txt", 0, ""
        try:
            for _ in range(MAX_REDIRECTS + 1):
                _throttle(urlparse(url).netloc.lower())
                resp = _http_get(url)
                status = resp["status"]
                if status in (301, 302, 303, 307, 308) and resp["headers"].get("location"):
                    url = urljoin(url, resp["headers"]["location"])
                    continue
                if status == 200:
                    text = resp["body"][:500_000].decode("utf-8", errors="replace")
                break
        except requests.RequestException as e:
            status, text = 0, f"network error: {type(e).__name__}"
        rec = {"origin": origin, "status": status, "text": text, "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%S")}
        cache_put(NS_ROBOTS, key, rec)
    _robots_mem[origin] = rec
    return rec


_UA_TOKEN = USER_AGENT.split("/")[0].lower()  # "g18-veille-etudiante"


def _robots_groups(text: str) -> list[tuple[list[str], list[tuple[str, str]], float | None]]:
    """robots.txt groups: (user-agents, [(allow|disallow, pattern)], crawl delay)."""
    groups, agents, rules, delay, in_rules = [], [], [], None, False
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        field, value = (x.strip() for x in line.split(":", 1))
        field = field.lower()
        if field == "user-agent":
            if in_rules:
                groups.append((agents, rules, delay))
                agents, rules, delay, in_rules = [], [], None, False
            agents.append(value.lower())
        elif field in ("allow", "disallow"):
            in_rules = True
            if agents and value:
                rules.append((field, value))
        elif field == "crawl-delay":
            in_rules = True
            try:
                delay = float(value)
            except ValueError:
                pass
    if agents:
        groups.append((agents, rules, delay))
    return groups


def _rule_matches(pattern: str, path: str) -> bool:
    rx = "".join(".*" if c == "*" else re.escape(c) for c in pattern.rstrip("$"))
    return re.match(rx + ("$" if pattern.endswith("$") else ""), path) is not None


def _rfc9309(text: str, url: str) -> tuple[bool, float]:
    """RFC 9309 reading (wildcards * and $, longest match wins, Allow wins a tie): (allowed, crawl delay)."""
    groups = _robots_groups(text)
    mine = [g for g in groups if any(a != "*" and a in _UA_TOKEN for a in g[0])]
    chosen = mine or [g for g in groups if "*" in g[0]]
    p = urlparse(url)
    path = (p.path or "/") + (f";{p.params}" if p.params else "") + (f"?{p.query}" if p.query else "")
    best_len, allowed = -1, True
    for _, rules, _ in chosen:
        for kind, pattern in rules:
            if _rule_matches(pattern, path):
                n = len(pattern)
                if n > best_len or (n == best_len and kind == "allow"):
                    best_len, allowed = n, kind == "allow"
    delays = [g[2] for g in chosen if g[2] is not None]
    return allowed, max(delays) if delays else 0.0


def robots_verdict(url: str) -> tuple[bool, str, float]:
    """(allowed, detail, crawl delay in s) for our User-Agent on this URL.

    200: the rules apply, read twice: urllib.robotparser and an RFC 9309 reading (it adds the * and $ wildcards and
    decimal Crawl-delay values that robotparser ignores); the page is allowed only when both allow it.
    401/403: everything disallowed (convention of urllib.robotparser). Other 4xx (no robots.txt): everything allowed.
    5xx or unreachable: everything disallowed (RFC 9309, prudent).
    """
    rec = _robots_record(_origin(url))
    status = rec["status"]
    if status in (401, 403):
        return False, "robots_forbidden", 0.0
    if status == 0 or status >= 500:
        return False, "robots_unreachable", 0.0
    if status != 200:
        return True, "no_robots", 0.0
    rp = RobotFileParser()
    rp.parse(rec["text"].splitlines())
    rfc_allowed, delay = _rfc9309(rec["text"], url)
    rp_delay = rp.crawl_delay(USER_AGENT)
    delay = max(delay, float(rp_delay) if rp_delay else 0.0)
    if delay > MAX_CRAWL_DELAY_S:
        return False, "crawl_delay_too_long", delay
    if not (rp.can_fetch(USER_AGENT, url) and rfc_allowed):
        return False, "robots_disallow", delay
    return True, "robots_allow", delay


_TDM_META = re.compile(
    rb"<meta[^>]+name=[\"']tdm-reservation[\"'][^>]*content=[\"']1[\"']"
    rb"|<meta[^>]+content=[\"']1[\"'][^>]*name=[\"']tdm-reservation[\"']",
    re.I,
)


def tdm_reserved(headers: dict, body: bytes) -> bool:
    """True when the page reserves its text and data mining rights (TDM Reservation Protocol, header or meta)."""
    if str(headers.get("tdm-reservation", "")).strip() == "1":
        return True
    return bool(_TDM_META.search(body[:400_000]))


# ---------------------------------------------------------------- Page reading


def _extract(body: bytes, url: str) -> dict:
    """trafilatura: main text, title, date, site name ({} when nothing could be extracted)."""
    import trafilatura  # imported here: heavy, and not needed when everything is cached

    out = trafilatura.extract(body, url=url, output_format="json", with_metadata=True, include_comments=False,
                              include_tables=False, deduplicate=False)  # fmt: skip
    # (deduplicate stays off: trafilatura's memory is process-wide, the result would depend on the fetch order)
    if not out:
        return {}
    try:
        return json.loads(out)
    except json.JSONDecodeError:
        return {}


def _page_record(url: str, outcome: str, detail: str, **extra) -> dict:
    rec = {"url": url, "outcome": outcome, "detail": detail, "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%S")}
    rec.update(extra)
    return rec


def fetch_page(url: str, offline: bool = False) -> dict | None:
    """Read one article page politely; cached (extracted text and metadata only, never the HTML).
    Offline: the cached record, or None when the page was never read (no network at all).

    Returns {"url", "outcome" (ok, robots_disallowed, http_error, empty_or_paywall), "detail", "http_status",
    "final_url", "title", "date", "sitename", "text", "text_chars"}.
    """
    key = cache_key("page", url)
    hit = cache_get(NS_PAGES, key)
    if offline:
        return hit  # robots.txt was checked when the page was read
    if hit is not None:
        if hit.get("outcome") == OK:  # re-check the (cached) robots.txt: a stricter reading must win over old text
            for u in dict.fromkeys([hit["url"], hit.get("final_url") or hit["url"]]):
                allowed, detail, _ = robots_verdict(u)
                if not allowed:
                    hit = _page_record(url, ROBOTS_DISALLOWED, detail, final_url=u)
                    cache_put(NS_PAGES, key, hit)
                    break
        return hit
    rec = _fetch_page_live(url)
    cache_put(NS_PAGES, key, rec)
    return rec


def _fetch_page_live(url: str) -> dict:
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        allowed, detail, delay = robots_verdict(current)
        if not allowed:
            return _page_record(url, ROBOTS_DISALLOWED, detail, final_url=current)
        _throttle(urlparse(current).netloc.lower(), max(HOST_MIN_INTERVAL_S, delay))
        try:
            resp = _http_get(current)
        except requests.RequestException as e:
            return _page_record(url, HTTP_ERROR, f"network_{type(e).__name__}", final_url=current, http_status=None)
        status = resp["status"]
        if status in (301, 302, 303, 307, 308) and resp["headers"].get("location"):
            current = urljoin(current, resp["headers"]["location"])
            continue
        if status != 200:
            return _page_record(url, HTTP_ERROR, f"http_{status}", final_url=current, http_status=status)
        ctype = resp["headers"].get("content-type", "").lower()
        if ctype and "html" not in ctype and "xml" not in ctype:
            return _page_record(url, EMPTY_OR_PAYWALL, "not_html", final_url=current, http_status=status)
        if tdm_reserved(resp["headers"], resp["body"]):
            return _page_record(url, ROBOTS_DISALLOWED, "tdm_reservation", final_url=current, http_status=status)
        doc = _extract(resp["body"], current)
        text = (doc.get("text") or "").strip()
        base = dict(final_url=current, http_status=status, title=(doc.get("title") or "").strip(),
                    date=doc.get("date") or "", sitename=doc.get("sitename") or "", text_chars=len(text))  # fmt: skip
        if len(text) < MIN_TEXT_CHARS:
            return _page_record(url, EMPTY_OR_PAYWALL, "short_text", text=text, **base)
        return _page_record(url, OK, "read", text=text[:MAX_TEXT_CHARS], **base)
    return _page_record(url, HTTP_ERROR, "too_many_redirects", final_url=current, http_status=None)


# ---------------------------------------------------------------- One trend, end to end (listing + reading)


def mentions_trend(trend: Trend, *texts: str) -> bool:
    """The trend's regex (Jae-heun's BigQuery pattern) on the lowercase text."""
    rx = re.compile(trend.pattern)
    return any(rx.search((t or "").lower()) for t in texts)


DUPLICATE_SHARE = 0.5  # share of the shorter page's sentences found in an earlier page


def _sentences(text: str) -> set[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n+", text or "")
    return {normalize_title(p) for p in parts if len(p.strip()) >= 40}


def near_duplicate(a: set[str], b: set[str], share: float = DUPLICATE_SHARE) -> bool:
    """True when two pages share at least `share` of the shorter one's sentences (a syndicated copy)."""
    return bool(a and b) and len(a & b) / min(len(a), len(b)) >= share


def collect(trend: Trend, reference_month: str = REFERENCE_MONTH, offline: bool = False) -> dict:
    """List, pick and read the articles of one trend. Off-topic here = the trend's regex is not in the page;
    duplicate = the same story as a page already read for this trend (sister sites often republish one story
    under another title), so it counts once.

    Offline: only the cache is read (status "not_cached" when the listing is missing, outcome "not_fetched" for a
    page never read).
    Returns {"trend", "query", "window": [start, end], "status" ("ok", "api_error" or "not_cached"), "error",
    "listed", "articles": [picked article + "date", "domain", "page" record, "outcome"]}.
    """
    start, end = window(reference_month)
    params = api_params(trend, reference_month)
    out = {"trend": trend.id, "query": params["query"], "window": [start, end], "status": "ok", "error": None,
           "listed": 0, "articles": []}  # fmt: skip
    if offline:
        hit = cache_get(NS_ARTLIST, cache_key("artlist", params))
        if hit is None:
            out["status"] = "not_cached"
            return out
        listing = {"articles": hit["answer"].get("articles", [])}
    else:
        try:
            listing = list_articles(trend, reference_month)
        except GdeltError as e:
            log.error("GDELT listing failed for %s: %s", trend.id, e)
            out.update(status="api_error", error=str(e))
            return out
    out["listed"] = len(listing["articles"])
    picked = pick_articles(listing["articles"])
    seen: list[set[str]] = []
    for i, a in enumerate(picked, 1):
        page = fetch_page(a["url"], offline=offline)
        if page is None:
            page = {"url": a["url"], "outcome": NOT_FETCHED, "detail": "not_in_cache"}
        outcome = page["outcome"]
        if outcome == OK:
            sentences = _sentences(page.get("text", ""))
            if any(near_duplicate(sentences, s) for s in seen):
                outcome = DUPLICATE
            else:
                seen.append(sentences)
                if not mentions_trend(trend, page.get("text", ""), page.get("title", ""), a.get("title", "")):
                    outcome = OFF_TOPIC
        log.info("%s %d/%d %s -> %s (%s)", trend.id, i, len(picked), domain_of(a), outcome, page.get("detail"))
        out["articles"].append({
            "url": a["url"], "gdelt_title": (a.get("title") or "").strip(), "seendate": a.get("seendate", ""),
            "date": seen_date(a.get("seendate", "")), "domain": domain_of(a), "language": a.get("language", ""),
            "sourcecountry": a.get("sourcecountry", ""), "page": page, "outcome": outcome,
        })  # fmt: skip
    return out


def outcome_counts(collected: dict) -> dict:
    counts = {k: 0 for k in (OK, ROBOTS_DISALLOWED, HTTP_ERROR, EMPTY_OR_PAYWALL, OFF_TOPIC, DUPLICATE, NOT_FETCHED)}
    for a in collected["articles"]:
        counts[a["outcome"]] = counts.get(a["outcome"], 0) + 1
    return counts


if __name__ == "__main__":  # listing and reading only (no model): cd ia && ../.venv/bin/python -m pipeline.sources.articles
    import sys

    from ..contract import TRENDS, TREND_BY_ID

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    chosen = [TREND_BY_ID[x] for x in sys.argv[1:]] or TRENDS
    for t in chosen:
        c = collect(t)
        print(t.id, c["status"], "listed", c["listed"], "picked", len(c["articles"]), outcome_counts(c), flush=True)
