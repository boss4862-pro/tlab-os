"""TLaB OS v7 regression tests: bias parsing, USD-first news priority, macro verdict,
member-safe institutional liquidity map, smart-money COT shape, /api/macro cache."""
import importlib
import json
import math
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.engines.bias import normalize_morning_bias, parse_bias_from_text, resolve_bias_pct
from backend.engines.liquidity_map import FORBIDDEN_PUBLIC, assert_member_safe, build_liquidity_map, levels_from_oi_model
from backend.engines.macro_bias import compute_macro_bias
from backend.engines.news_priority import effective_impact, is_gold_relevant, pick_next_high, priority_key

ROOT = Path(__file__).resolve().parent.parent


# ---------------------------------------------------------------- bias parsing
def test_bias_prose_down_first():
    assert parse_bias_from_text("ให้น้ำหนักฝั่งลง 65% / ฝั่งขึ้น 35% เน้นรอเด้งดัก Sell") == (35, 65)


def test_bias_prose_short_form():
    assert parse_bias_from_text("ขึ้น 35% / ลง 65%") == (35, 65)


def test_bias_morning_intel_regression_50_50_vs_65_35():
    """Real regression: bull_pct/bear_pct fell back to 50/50 while daily_bias said 65/35."""
    intel = {
        "bull_pct": 50,
        "bear_pct": 50,
        "daily_bias": "โครงสร้าง H4/H1 ขาลงชัดเจน ให้น้ำหนักฝั่งลง 65% / ฝั่งขึ้น 35% เน้นรอเด้งดัก Sell",
    }
    out = normalize_morning_bias(intel)
    assert (out["bias_up_pct"], out["bias_down_pct"]) == (35, 65)
    assert (out["bull_pct"], out["bear_pct"]) == (35, 65)
    assert out["bias_source"] == "daily_bias"


def test_bias_explicit_fields_win_and_sum_to_100():
    up, down, src = resolve_bias_pct(bias_up_pct=70, bias_down_pct=None, daily_bias_text="ฝั่งลง 90%")
    assert (up, down, src) == (70, 30, "bias_up_pct")


def test_bias_real_numeric_split_beats_prose_and_true_5050_stays():
    assert resolve_bias_pct(bull_pct=40, bear_pct=60, daily_bias_text="ฝั่งลง 90%")[:2] == (40, 60)
    assert resolve_bias_pct(bull_pct=50, bear_pct=50, daily_bias_text="ไม่มีตัวเลข")[:2] == (50, 50)
    assert resolve_bias_pct()[:2] == (50, 50)


def test_bias_public_morning_intel_file_is_consistent():
    p = ROOT / "frontend" / "public" / "morning_intel.json"
    data = json.loads(p.read_text(encoding="utf-8"))
    norm = normalize_morning_bias(data)
    assert norm["bias_up_pct"] + norm["bias_down_pct"] == 100
    assert (data.get("bias_up_pct"), data.get("bias_down_pct")) == (norm["bias_up_pct"], norm["bias_down_pct"])


# ---------------------------------------------------------------- USD news priority
def _ev(title, country, impact, when, now):
    dt = when.astimezone(timezone.utc)
    return {
        "title": title,
        "country": country,
        "impact": effective_impact(title, country, impact),
        "gold_relevant": is_gold_relevant(title, country),
        "date_iso": dt.isoformat(),
        "minutes_until": int((dt - now).total_seconds() // 60),
    }


def test_usd_nfp_beats_cad_employment_same_minute():
    now = datetime(2026, 12, 2, 5, 0, tzinfo=timezone.utc)
    t = now + timedelta(days=3, hours=1)
    events = [
        _ev("Employment Change", "CAD", "High", t, now),   # alphabetically first
        _ev("Non-Farm Employment Change", "USD", "High", t, now),
    ]
    assert pick_next_high(events)["country"] == "USD"
    assert sorted(events, key=priority_key)[0]["title"] == "Non-Farm Employment Change"


def test_us_adp_low_in_feed_is_upgraded_and_not_skipped():
    now = datetime(2026, 12, 2, 5, 0, tzinfo=timezone.utc)
    adp = _ev("ADP Non-Farm Employment Change", "USD", "Low", now + timedelta(hours=8), now)
    nfp = _ev("Non-Farm Employment Change", "USD", "High", now + timedelta(days=3), now)
    assert adp["impact"] == "High" and adp["gold_relevant"] is True
    assert pick_next_high([nfp, adp])["title"].startswith("ADP")


@pytest.mark.parametrize(
    "title",
    ["Non-Farm Employment Change", "ADP Non-Farm Employment Change", "CPI m/m", "Core PCE Price Index m/m", "PPI m/m",
     "FOMC Statement", "Federal Funds Rate", "ISM Manufacturing PMI", "Retail Sales m/m", "JOLTS Job Openings",
     "Advance GDP q/q", "Unemployment Claims", "Fed Chair Powell Speaks", "Warsh Speaks"],
)
def test_gold_relevant_us_releases_always_high(title):
    assert effective_impact(title, "USD", "Low") == "High"
    assert is_gold_relevant(title, "USD")


def test_non_us_employment_is_not_gold_relevant():
    assert not is_gold_relevant("Employment Change", "CAD")
    assert effective_impact("Employment Change", "CAD", "Low") == "Low"


def test_calendar_parser_orders_usd_first_and_keeps_adp():
    from backend.connectors.market_data import _parse_calendar_events

    now = datetime(2026, 12, 2, 5, 0, tzinfo=timezone.utc)
    nfp_time = "2026-12-05T08:30:00-05:00"
    raw = [
        {"title": "Employment Change", "country": "CAD", "impact": "High", "date": nfp_time, "forecast": "", "previous": ""},
        {"title": "Non-Farm Employment Change", "country": "USD", "impact": "High", "date": nfp_time, "forecast": "92K", "previous": "165K"},
        {"title": "ADP Non-Farm Employment Change", "country": "USD", "impact": "Low", "date": "2026-12-02T08:15:00-05:00", "forecast": "80K", "previous": "86K"},
        {"title": "Some Minor Release", "country": "USD", "impact": "Low", "date": "2026-12-02T09:00:00-05:00"},
    ]
    events = _parse_calendar_events(raw, now)
    titles = [e["title"] for e in events]
    assert "Some Minor Release" not in titles
    assert titles[0].startswith("ADP")
    assert titles.index("Non-Farm Employment Change") < titles.index("Employment Change")
    assert pick_next_high(events)["title"].startswith("ADP")


# ---------------------------------------------------------------- macro verdict
def test_macro_verdict_never_says_tailwind_with_5pct_yield_and_strong_dollar():
    v = compute_macro_bias(
        dxy={"price": 104.74, "change_pct": 0.0},
        us10y={"price": 5.06, "change_pct": 0.0},
        vix={"price": 18.0, "change_pct": 0.0},
        silver={"price": 38.0, "change_pct": 0.0},
    )
    assert v["bias"] == "BEARISH"
    assert "หนุนทอง" not in v["verdict_th"]


def test_macro_verdict_tailwind_and_neutral():
    bull = compute_macro_bias({"price": 98.5, "change_pct": -0.3}, {"price": 3.8, "change_pct": -1.2}, None, None)
    assert bull["bias"] == "BULLISH"
    mixed = compute_macro_bias({"price": 104.2, "change_pct": 0.0}, {"price": 3.8, "change_pct": 0.0}, None, None)
    assert mixed["bias"] == "NEUTRAL"


# ---------------------------------------------------------------- liquidity map compliance
def _synthetic_candles(spot=3582.0, n=160):
    out = []
    for i in range(n):
        base = spot + math.sin(i / 7) * 25
        out.append({"time": 1_700_000_000 + i * 3600, "open": base, "high": base + 9, "low": base - 9, "close": base + 1, "volume": 100 + i % 17})
    return out


def test_liquidity_payload_is_member_safe_with_real_snapshot_levels():
    from backend.connectors.cme_oi_gex import build_cme_oi_gex

    model = build_cme_oi_gex(3582.78, 18.7)
    levels, max_pain, pivot = levels_from_oi_model(model)
    payload = build_liquidity_map(3582.78, 18.7, _synthetic_candles(), levels, max_pain, pivot, is_estimated=model["is_estimated"])
    text = json.dumps(payload, ensure_ascii=False)
    assert not FORBIDDEN_PUBLIC.search(text), FORBIDDEN_PUBLIC.search(text)
    for word in ("CME", "Call Wall", "Put Wall", "Max Pain", "Open Interest", "GEX", "call_oi", "put_oi", "strike"):
        assert word.lower() not in text.lower()
    assert not re.search(r"\bOI\b", text)
    kinds = {z["kind"] for z in payload["zones"]}
    assert {"reversal", "stop_hunt"} <= kinds
    assert payload["profile"] and all(0 <= b["intensity"] <= 100 for b in payload["profile"])
    assert payload["profile"] == sorted(payload["profile"], key=lambda b: -b["price"])
    assert payload["badge"] in ("MODEL EST.", "SNAPSHOT")
    assert_member_safe(payload)


def test_liquidity_works_without_snapshot():
    payload = build_liquidity_map(3600.0, 20.0, _synthetic_candles(3600.0), [], None, None, is_estimated=True)
    assert payload["zones"] and payload["badge"] == "MODEL EST."
    assert_member_safe(payload)


def test_member_safe_guard_rejects_leaks():
    for bad in ({"a": "CME data"}, {"a": "Call Wall 3700"}, {"a": "max pain"}, {"call_oi": 5}, {"a": "net GEX"}, {"a": "open interest"}):
        with pytest.raises(ValueError):
            assert_member_safe(bad)


def test_published_static_feeds_are_member_safe_when_present():
    for name in ("liquidity_map.json", "smart_money.json"):
        p = ROOT / "frontend" / "public" / name
        if p.exists():
            assert_member_safe(json.loads(p.read_text(encoding="utf-8")))


def test_v7_frontend_sources_have_no_forbidden_public_terms():
    v7 = ROOT / "frontend" / "src" / "v7"
    if not v7.exists():
        pytest.skip("v7 sources not present")
    pat = re.compile(r"\bCME\b|call[\s_-]*wall|put[\s_-]*wall|max[\s_-]*pain|open[\s_-]*interest|\bOI\b|\bGEX\b", re.IGNORECASE)
    leaks = []
    for f in v7.rglob("*"):
        if f.suffix in (".ts", ".tsx", ".css"):
            for i, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
                if pat.search(line):
                    leaks.append(f"{f.name}:{i}")
    assert not leaks, leaks


# ---------------------------------------------------------------- smart money payload
def test_smart_money_payload_shape_and_trend():
    from backend.connectors.liquidity_service import build_smart_money_payload

    rows = [
        {"report_date_as_yyyy_mm_dd": f"2026-11-{d:02d}T00:00:00.000", "m_money_positions_long_all": 100000 + i * 4000,
         "m_money_positions_short_all": 20000, "prod_merc_positions_long": 12000, "prod_merc_positions_short": 20000 + i * 1500}
        for i, d in enumerate([3, 10, 17, 24, 30])
    ]
    out = build_smart_money_payload(rows)
    assert [s["date"] for s in out["series"]] == sorted(s["date"] for s in out["series"])
    assert out["summary"]["funds_net"] == 100000 + 4 * 4000 - 20000
    assert "สะสม" in out["summary"]["funds_trend_th"]
    assert_member_safe(out)
    assert build_smart_money_payload([])["series"] == []


# ---------------------------------------------------------------- API: macro cache + liquidity endpoint
@pytest.fixture()
def api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("TLAB_DB_PATH", str(tmp_path / "v7.db"))
    monkeypatch.setenv("TLAB_SETUP_TOKEN", "test-setup-token")
    import backend.config as cfg_mod
    import backend.database as db_mod
    import backend.auth as auth_mod
    import backend.main as main_mod

    importlib.reload(cfg_mod)
    importlib.reload(db_mod)
    importlib.reload(auth_mod)
    importlib.reload(main_mod)
    main_mod._RATE_BUCKETS.clear()
    main_mod._MACRO_CACHE.clear()
    main_mod._MACRO_PARTS.clear()
    with TestClient(main_mod.app) as c:
        yield c, main_mod


def test_api_macro_is_cached_between_calls(api):
    client, main_mod = api
    calls = {"n": 0}

    async def fake_build(sym):
        calls["n"] += 1
        return {"sym": sym, "n": calls["n"]}

    main_mod._build_macro = fake_build
    a = client.get("/api/macro").json()
    b = client.get("/api/macro").json()
    assert calls["n"] == 1 and a == b


def test_api_macro_slow_upstream_falls_back_to_last_good(api):
    import asyncio

    client, main_mod = api
    main_mod._MACRO_PART_TIMEOUT = 0.05
    main_mod._MACRO_PARTS["news"] = {"items": ["last-good"]}

    async def slow():
        await asyncio.sleep(1.0)
        return {"items": []}

    got = asyncio.run(main_mod._macro_part("news", slow()))
    assert got == {"items": ["last-good"]}


def test_api_liquidity_endpoint_member_safe(api):
    client, main_mod = api
    payload = build_liquidity_map(3582.0, 18.0, _synthetic_candles(), [(3600.0, 100, 50), (3550.0, 40, 120)], 3575.0, 3590.0, is_estimated=False)

    async def fake(expiry_mode="all"):
        return payload

    main_mod.compute_liquidity_payload = fake
    r = client.get("/api/liquidity-map")
    assert r.status_code == 200
    body = r.json()
    assert body["member_safe"] is True
    assert not FORBIDDEN_PUBLIC.search(json.dumps(body, ensure_ascii=False))


def test_api_morning_intel_returns_consistent_bias(api):
    client, _ = api
    body = client.get("/api/morning-intel").json()
    if body.get("has_morning_brief"):
        assert body["bias_up_pct"] + body["bias_down_pct"] == 100
        assert body["bull_pct"] == body["bias_up_pct"]


def test_tmgm_unblocked_while_forbidden_phrases_stay_blocked():
    from scripts.sync_tlab_feeds import find_blocked_wording

    assert find_blocked_wording("บอส Account Manager ของ TMGM #TMGM") is None
    assert find_blocked_wording("บริการดูแลพอร์ตทองคำ") is not None
    assert find_blocked_wording("ทัก @tradelikeaboss") is not None
    assert find_blocked_wording("CME Call Wall") is not None


def test_video_briefs_feed_is_view_only_and_7_day_capped():
    p = ROOT / "frontend" / "public" / "video_briefs.json"
    if not p.exists():
        pytest.skip("video_briefs.json not generated yet")
    data = json.loads(p.read_text(encoding="utf-8"))
    assert data.get("view_only") is True
    assert data.get("allow_download") is False
    items = data.get("items") or []
    assert 1 <= len(items) <= 7
    raw = json.dumps(data, ensure_ascii=False).lower()
    assert ".mp4" not in raw
    assert "drive.google.com" not in raw
    for it in items:
        assert str(it.get("fb_url", "")).startswith("https://www.facebook.com/")
        assert str(it.get("embed_url", "")).startswith("https://www.facebook.com/plugins/video.php?")
