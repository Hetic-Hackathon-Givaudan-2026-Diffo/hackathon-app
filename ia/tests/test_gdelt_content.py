"""Offline tests of the "gdelt_content" brick, written from docs/data/pipeline/contrat.md and the brick's brief.

The network (GDELT API, article pages, robots.txt) and the local model (local_ai.ask_json) are replaced by fakes;
the disk cache points to a temporary folder. Run: cd ia && ../.venv/bin/python -m pytest tests/test_gdelt_content.py
"""

from __future__ import annotations

import json

import pytest

from pipeline import common, local_ai
from pipeline.contract import SOURCE_FAMILY, TRENDS, TREND_BY_ID, Evidence, Signal
from pipeline.signals import gdelt_content as gc
from pipeline.sources import articles

ARTICLE_SENTENCE = "Matcha is now sold in every major supermarket chain and sales have grown for five years."


def _html(title: str, body: str, page_id: str = "") -> bytes:
    paras = "".join(f"<p>{body} Note {i} of report {page_id} adds more context about the market and its consumers.</p>"
                    for i in range(8))  # fmt: skip
    return f"<html><head><title>{title}</title></head><body><article><h1>{title}</h1>{paras}</article></body></html>".encode()


@pytest.fixture
def offline(tmp_path, monkeypatch):
    """Fake network and model; the cache lives in a temporary folder; no sleeping."""
    monkeypatch.setattr(common, "CACHE", tmp_path / "cache")
    monkeypatch.setattr(articles, "_sleep", lambda s: None)
    monkeypatch.setattr(articles, "_robots_mem", {})
    monkeypatch.setattr(articles, "_host_last", {})
    calls = {"api": 0, "http": [], "ask": 0}

    def fake_api(params):
        calls["api"] += 1
        q = params["query"]
        trend = next(t for t in TRENDS if q.startswith(t.gdelt_query))
        arts = [{"url": f"https://site{i}.example/{trend.id}/{i}", "title": f"{trend.name} story {i}",
                 "seendate": f"202610{i + 1:02d}T120000Z", "domain": f"site{i}.example", "language": "English",
                 "sourcecountry": "United States"} for i in range(6)]  # fmt: skip
        return 200, json.dumps({"articles": arts})

    def fake_http(url):
        calls["http"].append(url)
        if url.endswith("/robots.txt"):
            if "site5." in url:
                return {"status": 200, "headers": {}, "body": b"User-agent: *\nDisallow: /", "url": url}
            return {"status": 404, "headers": {}, "body": b"", "url": url}
        if "/4" in url:
            return {"status": 403, "headers": {}, "body": b"", "url": url}
        trend_id = url.split("/")[3]
        name = TREND_BY_ID[trend_id].name
        body = f"{ARTICLE_SENTENCE.replace('Matcha', name)}"
        page_id = url.split("/", 3)[3].replace("/", "-")
        return {"status": 200, "headers": {"content-type": "text/html"}, "body": _html(f"{name} story", body, page_id),
                "url": url}  # fmt: skip

    def fake_ask(system, user, *, namespace, schema=None, validate=None, **kw):
        calls["ask"] += 1
        name = user.split("TREND: ")[1].split(" (")[0]
        obj = {"on_topic": True, "value": 1, "quote": ARTICLE_SENTENCE.replace("Matcha", name),
               "reason_fr": "L'article montre une adoption durable."}  # fmt: skip
        if validate:
            validate(obj)
        return obj

    monkeypatch.setattr(articles, "_api_get", fake_api)
    monkeypatch.setattr(articles, "_http_get", fake_http)
    monkeypatch.setattr(local_ai, "ask_json", fake_ask)
    monkeypatch.setattr(local_ai, "is_up", lambda model=local_ai.MODEL: True)
    return calls


# ---------------------------------------------------------------- Aggregation thresholds


def test_three_informative_articles_are_enough():
    agg = gc.aggregate([1, 1, -1])  # (2 - 1) / 3 = 0.333 >= 0.3
    assert agg["value"] == 1 and agg["rule"] == "adoption" and agg["informative"] == 3
    assert agg["confidence"] == pytest.approx(0.3 * min(1, 1 / 3 + 0.3), abs=1e-3)


def test_too_few_informative_articles_give_zero():
    for values in ([], [0, 0, 0, 0], [1, 1], [1, 1, 0, 0, 0], [-1, -1, 0]):
        agg = gc.aggregate(values)
        assert agg["value"] == 0 and agg["rule"] == "trop_peu" and agg["confidence"] == 0.0


def test_balance_thresholds():
    assert gc.aggregate([1, 1, 1])["value"] == 1  # balance 1
    assert gc.aggregate([-1, -1, -1])["value"] == -1  # balance -1
    # exactly 0.3: (13 - 7) / 20 = 0.3 -> +1 ; (7 - 13) / 20 = -0.3 -> -1
    assert gc.aggregate([1] * 13 + [-1] * 7)["value"] == 1
    assert gc.aggregate([1] * 7 + [-1] * 13)["value"] == -1
    # just below: (6 - 4) / 10 = 0.2 -> 0, "partage"
    agg = gc.aggregate([1] * 6 + [-1] * 4)
    assert agg["value"] == 0 and agg["rule"] == "partage" and agg["confidence"] > 0
    # zeros do not count in the balance
    agg = gc.aggregate([1, 1, 1, -1] + [0] * 20)
    assert agg["informative"] == 4 and agg["balance"] == 0.5 and agg["value"] == 1


def test_confidence_formula_and_bounds():
    assert gc.confidence(10, 1.0) == 1.0
    assert gc.confidence(5, 1.0) == 0.5
    assert gc.confidence(20, 0.0) == 0.3
    assert gc.confidence(2, 1.0) == 0.0
    for n in range(0, 30):
        for b in (-1.0, -0.5, 0.0, 0.3, 1.0):
            assert 0.0 <= gc.confidence(n, b) <= 1.0


# ---------------------------------------------------------------- Quote check (an invented quote is rejected)


def test_invented_quote_is_rejected():
    article = "Matcha lattes are on every menu.\nSales rose 40% in three years, the report says."
    validate = gc.make_validator(article)
    ok = {"on_topic": True, "value": 1, "quote": "Sales rose 40% in three years, the report says.", "reason_fr": "x"}
    validate(ok)
    # whitespace, curly quotes and an outer pair of quotation marks are tolerated
    validate({**ok, "quote": "  “Sales  rose 40%\nin three years, the report says.” "})
    with pytest.raises(ValueError):
        validate({**ok, "quote": "Matcha is here to stay, experts say."})
    with pytest.raises(ValueError):
        validate({**ok, "quote": "Sales rose 50% in three years, the report says."})
    with pytest.raises(ValueError):
        validate({**ok, "quote": "x" * 300})


def test_quote_longer_than_280_characters_is_rejected():
    long_sentence = "Matcha " + "and more matcha " * 18 + "is everywhere."  # a real sentence of about 300 chars
    assert len(long_sentence) > 280
    validate = gc.make_validator("Intro.\n" + long_sentence + "\nOutro.")
    ok = {"on_topic": True, "value": 1, "quote": long_sentence[:200], "reason_fr": "x"}
    validate(ok)  # a continuous part of a long sentence is fine
    with pytest.raises(ValueError):
        validate({**ok, "quote": long_sentence})


def test_validator_checks_types():
    validate = gc.make_validator("Matcha lattes are on every menu in town.")
    good = {"on_topic": True, "value": 0, "quote": "Matcha lattes are on every menu in town.", "reason_fr": "x"}
    validate(good)
    for bad in ({**good, "on_topic": "yes"}, {**good, "value": 2}, {**good, "value": True}, {**good, "value": "1"},
                {**good, "quote": None}, {**good, "reason_fr": ""}):  # fmt: skip
        with pytest.raises(ValueError):
            validate(bad)
    validate({"on_topic": False, "value": 0, "quote": "", "reason_fr": "Hors sujet."})  # no quote needed off topic


def test_find_quote_returns_the_article_span():
    article = "He said: “Hot honey is here to stay.” Then he left."
    assert gc.find_quote(article, '"Hot honey is here to stay."') == "Hot honey is here to stay."


# ---------------------------------------------------------------- Cutoff: not replayable


def test_cutoff_gives_empty_signals(offline):
    signals = gc.compute_signals(TRENDS, cutoff="2025-06")
    assert [s.trend for s in signals] == [t.id for t in TRENDS]
    for s in signals:
        assert s.value == 0 and s.confidence == 0 and s.rule == "non_rejouable" and s.cutoff == "2025-06"
        assert s.source == "gdelt_content" and s.family == "content" and s.reasons
    assert offline["api"] == 0 and not offline["http"] and offline["ask"] == 0  # no network, no model


# ---------------------------------------------------------------- End to end, offline


def test_one_signal_per_trend_with_valid_fields(offline):
    signals = gc.compute_signals(TRENDS)
    assert [s.trend for s in signals] == [t.id for t in TRENDS]
    for s in signals:
        assert isinstance(s, Signal)
        assert s.source == "gdelt_content" and s.family == SOURCE_FAMILY["gdelt_content"] == "content"
        assert s.value in (-1, 0, 1)
        assert 0.0 <= s.confidence <= 1.0
        assert s.reasons and all(isinstance(r, str) and r for r in s.reasons)
        assert any(ch.isdigit() for ch in s.reasons[0])
        assert all(chr(0x2014) not in r for r in s.reasons)  # no em dash on screen
        assert s.cutoff is None and s.months_since_peak is None
        assert len(s.evidence) <= 4
        for e in s.evidence:
            assert isinstance(e, Evidence) and e.source == "GDELT" and e.url.startswith("https://")
            assert len(e.date) == 10 and e.date[4] == "-" and 0 <= e.reliability <= 100
            assert e.excerpt and len(e.excerpt) <= 280


def test_outcomes_are_counted(offline):
    s = gc.compute_signals([TREND_BY_ID["matcha"]])[0]
    m = s.measures
    # 6 listed and picked: site4 answers 403, site5's robots.txt disallows everything, 4 pages read and judged +1
    assert m["listed"] == 6 and m["picked"] == 6
    assert m["robots_disallowed"] == 1 and m["http_error"] == 1 and m["read"] == 4 and m["judged"] == 4
    assert m["plus"] == 4 and m["minus"] == 0 and s.value == 1 and s.rule == "adoption"
    assert s.confidence == pytest.approx(0.4)  # min(1, 4/10) x min(1, 1 + 0.3)
    assert all(e.status == "Retenu" for e in s.evidence) and len(s.evidence) == 4
    # the page of the disallowed site was never requested
    assert not any("site5.example/matcha" in u for u in offline["http"])
    stats = gc.run_stats()
    assert stats["totals"]["listed"] == 6 and stats["totals"]["read"] == 4 and stats["totals"]["judged"] == 4


def test_rerun_uses_the_cache(offline):
    gc.compute_signals([TREND_BY_ID["matcha"]])
    api, http = offline["api"], len(offline["http"])
    articles._robots_mem.clear()
    gc.compute_signals([TREND_BY_ID["matcha"]])
    assert offline["api"] == api and len(offline["http"]) == http  # nothing asked twice


def test_syndicated_copy_counts_once(offline, monkeypatch):
    real_http = articles._http_get

    def http(url):
        if url.endswith("/matcha/3"):  # site3 republishes site2's story under its own address
            url = url.replace("site3", "site2").replace("/3", "/2")
        return real_http(url)

    monkeypatch.setattr(articles, "_http_get", http)
    s = gc.compute_signals([TREND_BY_ID["matcha"]])[0]
    assert s.measures["duplicate"] == 1 and s.measures["read"] == 4 and s.measures["judged"] == 3


def test_off_topic_and_model_failure(offline, monkeypatch):
    def ask(system, user, *, namespace, schema=None, validate=None, **kw):
        if "report hot_honey-0 " in user:  # the first page: the model never gives a valid answer
            raise local_ai.AIError("no valid answer")
        return {"on_topic": False, "value": 1, "quote": "", "reason_fr": "Hors sujet."}

    monkeypatch.setattr(local_ai, "ask_json", ask)
    s = gc.compute_signals([TREND_BY_ID["hot_honey"]])[0]
    m = s.measures
    assert m["judge_error"] == 1 and m["off_topic_model"] == 3 and m["on_topic"] == 0
    assert s.value == 0 and s.confidence == 0 and not s.evidence


def test_rate_limit_answer_is_retried(offline, monkeypatch):
    answers = iter([(200, "Please limit requests to one every 5 seconds"), (429, ""), (200, '{"articles": []}')])
    pauses = []
    monkeypatch.setattr(articles, "_api_get", lambda params: next(answers))
    monkeypatch.setattr(articles, "_sleep", lambda s: pauses.append(s))
    s = gc.compute_signals([TREND_BY_ID["lunchly"]])[0]
    assert 45 in pauses and 90 in pauses  # growing pauses between tries
    assert s.value == 0 and s.confidence == 0 and s.rule == "pas_de_donnees" and s.measures["listed"] == 0


def test_gdelt_never_answers(offline, monkeypatch):
    monkeypatch.setattr(articles, "_api_get", lambda params: (200, "Please limit requests"))
    s = gc.compute_signals([TREND_BY_ID["crookie"]])[0]
    assert s.value == 0 and s.confidence == 0 and "GDELT" in s.reasons[0]
    assert not (common.CACHE / articles.NS_ARTLIST).exists()  # a failure is never cached: a rerun asks again


def test_model_never_comes(offline, monkeypatch):
    monkeypatch.setattr(local_ai, "is_up", lambda model=local_ai.MODEL: False)
    monkeypatch.setattr(gc, "MODEL_WAIT_MAX_S", 0)
    s = gc.compute_signals([TREND_BY_ID["matcha"]])[0]
    assert s.value == 0 and s.confidence == 0 and s.rule == "modele_absent"
    assert offline["ask"] == 0


# ---------------------------------------------------------------- Picking and politeness


def test_pick_articles_dedupes_and_caps_domains():
    arts = [{"url": f"https://a.com/{i}", "title": "Same Title!", "domain": "a.com", "language": "English"}
            for i in range(3)]  # fmt: skip
    arts += [{"url": f"https://b.com/{i}", "title": f"B {i}", "domain": "b.com", "language": "English"}
             for i in range(5)]  # fmt: skip
    arts += [{"url": "https://c.com/1", "title": "C", "domain": "c.com", "language": "Spanish"},
             {"url": "https://d.com/1", "title": "D", "domain": "d.com", "language": "English"}]  # fmt: skip
    picked = articles.pick_articles(arts, n=20, per_domain=3)
    urls = [a["url"] for a in picked]
    assert urls.count("https://a.com/0") == 1 and not {"https://a.com/1", "https://a.com/2"} & set(urls)
    assert sum(a["domain"] == "b.com" for a in picked) == 3
    assert urls[-1] == "https://c.com/1"  # English first
    assert len(articles.pick_articles(arts, n=2)) == 2


def test_window_is_the_last_three_months():
    assert articles.window("2026-11") == ("20260901000000", "20261130235959")
    assert articles.window("2026-02") == ("20251201000000", "20260228235959")


def test_robots_rules_with_wildcards():
    text = "User-agent: *\nDisallow: /*?\nAllow: /*?page\nCrawl-delay: 2.5\n"
    assert articles._rfc9309(text, "https://x.com/a?utm=1") == (False, 2.5)
    assert articles._rfc9309(text, "https://x.com/a?page=2")[0] is True
    assert articles._rfc9309(text, "https://x.com/a")[0] is True


def test_tdm_reservation_is_an_opt_out():
    assert articles.tdm_reserved({"tdm-reservation": "1"}, b"")
    assert articles.tdm_reserved({}, b'<meta name="tdm-reservation" content="1">')
    assert not articles.tdm_reserved({}, b"<html></html>")


def test_excerpt_is_centered_on_the_mentions():
    text = "\n".join([f"Filler paragraph {i} " + "x" * 300 for i in range(40)] + ["Hot honey is on every menu now."]
                 + [f"Tail paragraph {i} " + "y" * 300 for i in range(40)])  # fmt: skip
    ex = gc.excerpt_for_model(text, TREND_BY_ID["hot_honey"].pattern, budget=2000)
    assert "Hot honey is on every menu now." in ex and len(ex) <= 2100


def test_sister_sites_count_as_one_site():
    assert articles.site_of("krab.iheart.com") == "iheart.com"
    assert articles.site_of("news.bbc.co.uk") == "bbc.co.uk"
    assert articles.site_of("mirror.co.uk") == "mirror.co.uk"
    path = "/featured/show/content/2026-09-02-the-full-show-podcast/"
    arts = [{"url": f"https://station{i}.iheart.com{path}", "title": f"The full show podcast of September | Station {i}",
             "domain": f"station{i}.iheart.com", "language": "English"} for i in range(6)]  # fmt: skip
    arts += [{"url": f"https://radio{i}.iheart.com/other/{i}", "title": f"Another story number {i}",
              "domain": f"radio{i}.iheart.com", "language": "English"} for i in range(6)]  # fmt: skip
    picked = articles.pick_articles(arts, n=20, per_domain=3)
    assert len(picked) == 3  # one copy of the show page, then the site cap (3 per iheart.com)
    assert sum(path in a["url"] for a in picked) == 1


# ---------------------------------------------------------------- Offline mode (cache only)


def _forbid_network_and_model(monkeypatch):
    def forbidden(*a, **k):
        raise AssertionError("offline mode touched the network or the model")

    monkeypatch.setattr(articles, "_api_get", forbidden)
    monkeypatch.setattr(articles, "_http_get", forbidden)
    monkeypatch.setattr(local_ai, "ask_json", forbidden)
    monkeypatch.setattr(local_ai, "is_up", forbidden)


def test_offline_with_an_empty_cache(offline, monkeypatch):
    _forbid_network_and_model(monkeypatch)
    signals = gc.compute_signals(TRENDS, offline=True)
    assert [s.trend for s in signals] == [t.id for t in TRENDS]
    for s in signals:
        assert s.value == 0 and s.confidence == 0 and s.rule == "pas_encore_lu"
        assert s.reasons == ["articles pas encore lus pour cette tendance"] and s.family == "content"


def test_offline_gives_the_same_signals_as_the_online_run(offline, monkeypatch):
    chosen = [TREND_BY_ID["matcha"], TREND_BY_ID["crookie"]]

    def real_cache_ask(system, user, *, namespace, schema=None, validate=None, **kw):  # caches like local_ai
        name = user.split("TREND: ")[1].split(" (")[0]
        obj = {"on_topic": True, "value": 1 if name == "Matcha" else -1,
               "quote": ARTICLE_SENTENCE.replace("Matcha", name), "reason_fr": "Raison."}  # fmt: skip
        validate(obj)
        common.cache_put(namespace, common.cache_key(local_ai.MODEL, system, user, schema), {"answer": obj})
        return obj

    monkeypatch.setattr(local_ai, "ask_json", real_cache_ask)
    online = gc.compute_signals(chosen)
    _forbid_network_and_model(monkeypatch)
    again = gc.compute_signals(chosen, offline=True)
    for a, b in zip(online, again):
        assert (a.trend, a.value, a.confidence, a.rule, a.reasons) == (b.trend, b.value, b.confidence, b.rule, b.reasons)
        assert [e.url for e in a.evidence] == [e.url for e in b.evidence]
    assert again[0].value == 1 and again[1].value == -1


def test_offline_with_missing_judgments(offline, monkeypatch):
    gc.compute_signals([TREND_BY_ID["hojicha"]])  # pages listed and read; the fake model never writes the cache
    _forbid_network_and_model(monkeypatch)
    s = gc.compute_signals([TREND_BY_ID["hojicha"], TREND_BY_ID["yuzu"]], offline=True)
    assert s[0].rule == "pas_encore_lu" and s[0].measures["judgments_missing"] == 4
    assert s[1].rule == "pas_encore_lu" and s[1].measures["listing_cached"] is False
