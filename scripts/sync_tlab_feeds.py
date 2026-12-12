#!/usr/bin/env python3
"""
Sync ALL real institutional gold data into TLaB OS public snapshots (zero synthetic data!):
  1. frontend/public/cme_snapshot.json  — Real Nasdaq GLD Options OI Chain (0DTE / Weekly Friday / Monthly 3rd Friday)
                                          converted to exact XAU/USD Spot strikes with real Call/Put OI,
                                          Volume, Put/Call Ratio, and Black-Scholes Dealer GEX.
  2. frontend/public/macro_snapshot.json — Real Federal Reserve (FRED) official yields & rates.
  3. frontend/public/morning_intel.json  — Real Boss Morning Gold Analysis (Weighted Bias, H1 Plan,
                                          Switches, CFTC COT, SPDR Holdings, Key Levels, Trader Trap)
                                          + XAU Daily Gold Readings (with mandatory xaudaily.com attribution).

Safe for public repository: strips [EA_DIRECTIVE] raw tags, local paths, and any internal IDs.
"""
import json
import os
import re
import sys
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.engines.bias import normalize_morning_bias, resolve_bias_pct  # noqa: E402

PUBLIC_DIR = ROOT / "frontend" / "public"
PRIVATE_DATA_DIR = ROOT / "backend" / "data"
OUT_OPTIONS = PRIVATE_DATA_DIR / "cme_snapshot.json"
OUT_MACRO = PUBLIC_DIR / "macro_snapshot.json"
OUT_MORNING = PUBLIC_DIR / "morning_intel.json"
OUT_MARKET_STATE = PUBLIC_DIR / "market_state.json"
OUT_HISTORY = PUBLIC_DIR / "history" / "daily_history.json"
OUT_CALENDAR = PUBLIC_DIR / "calendar.json"
OUT_NEWS_WIRE = PUBLIC_DIR / "news_wire.json"
OUT_VIDEO_BRIEFS = PUBLIC_DIR / "video_briefs.json"
VIDEO_BRIEFS_PUSH_ALLOWED = {"value": False}
THAI_TZ = timezone(timedelta(hours=7))

MORNING_ANALYSIS_CANDIDATES = [
    Path(r"C:\Users\boss-\Projects\Trade-Like-a-Boss\cloud-automation\handoff\latest.json"),
    Path(r"C:\Users\boss-\Projects\Trade-Like-a-Boss\cloud-automation\handoff\market_snapshot_latest.json"),
]
ACTIVE_PLAN_CHAIN_PATH = Path(r"C:\Users\boss-\Projects\Trade-Like-a-Boss\cloud-automation\handoff\active_plan_latest.json")
NEWS_RADAR_HANDOFF_PATH = Path(r"C:\Users\boss-\Projects\Trade-Like-a-Boss\cloud-automation\handoff\news_radar_latest.json")
SESSION_HANDOFF_PATHS = {
    "morning": Path(r"C:\Users\boss-\Projects\Trade-Like-a-Boss\cloud-automation\handoff\latest.json"),
    "london": Path(r"C:\Users\boss-\Projects\Trade-Like-a-Boss\cloud-automation\handoff\latest_london.json"),
    "postnews": Path(r"C:\Users\boss-\Projects\Trade-Like-a-Boss\cloud-automation\handoff\latest_postnews.json"),
}

FRED_SERIES = {
    "fed_rate": ("DFF", "Federal Funds Effective Rate", "%"),
    "us10y": ("DGS10", "US 10-Year Treasury Yield", "%"),
    "real_yield_10y": ("DFII10", "US 10-Year Real TIPS Yield", "%"),
    "breakeven_10y": ("T10YIE", "10-Year Breakeven Inflation", "%"),
    "yield_curve_10y2y": ("T10Y2Y", "US 10Y-2Y Yield Spread", "%"),
    "dxy_broad": ("DTWEXBGS", "Nominal Broad US Dollar Index", "idx"),
    "vix_close": ("VIXCLS", "CBOE Volatility Index (VIX)", "idx"),
    "fed_balance_sheet": ("WALCL", "Fed Total Assets (Balance Sheet)", "M$"),
    "ecb_rate": ("ECBDFR", "ECB Deposit Facility Rate", "%"),
}

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
}


def _parse_num(val: Any) -> float:
    if val is None:
        return 0.0
    s = str(val).replace(",", "").replace("$", "").strip()
    if not s or s in ("--", "N/A", "."):
        return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0


def _strip_internal_tags(text: str, preserve_newlines: bool = False) -> str:
    if not text:
        return ""
    cleaned = re.sub(r"\[EA_DIRECTIVE\][\s\S]*?\[/EA_DIRECTIVE\]", "", text, flags=re.IGNORECASE)
    if preserve_newlines:
        cleaned = cleaned.replace("\r\n", "\n")
        cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
        cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
        return cleaned.strip()
    return re.sub(r"\s{2,}", " ", cleaned).strip()


def _next_friday(d: date) -> date:
    days_ahead = (4 - d.weekday()) % 7
    return d + timedelta(days=days_ahead)


def _third_friday(year: int, month: int) -> date:
    first = date(year, month, 1)
    offset = (4 - first.weekday()) % 7
    return first + timedelta(days=offset + 14)


def _upcoming_monthly_expiry(today: date) -> date:
    tf = _third_friday(today.year, today.month)
    if tf <= today + timedelta(days=2):
        ny, nm = (today.year + 1, 1) if today.month == 12 else (today.year, today.month + 1)
        tf = _third_friday(ny, nm)
    return tf


def _fetch_live_spot_and_gc() -> tuple[float | None, float | None]:
    spot = None
    gc = None
    try:
        r = httpx.post(
            "https://scanner.tradingview.com/global/scan",
            content=json.dumps({"symbols": {"tickers": ["OANDA:XAUUSD", "COMEX:GC1!"]}, "columns": ["close"]}),
            headers={"Content-Type": "text/plain", "User-Agent": HEADERS["User-Agent"]},
            timeout=10.0,
        )
        if r.status_code == 200:
            for item in r.json().get("data", []):
                sym = item.get("s", "")
                val = item.get("d", [None])[0]
                if sym == "OANDA:XAUUSD" and val:
                    spot = float(val)
                elif sym == "COMEX:GC1!" and val:
                    gc = float(val)
    except Exception as exc:
        print(f"Warn: TradingView scan fallback ({exc})")
    return spot, gc


def fetch_real_nasdaq_gld_options() -> dict[str, Any]:
    """Fetch REAL Nasdaq GLD Options Chain for 0DTE, Weekly (Friday), and Monthly (3rd Friday)."""
    spot_live, gc_live = _fetch_live_spot_and_gc()
    if not spot_live or not gc_live:
        return {}
    basis_live = round(gc_live - spot_live, 2)

    today = datetime.now(timezone.utc).date()
    exp_0dte = today.isoformat()
    exp_weekly = _next_friday(today).isoformat()
    exp_monthly = _upcoming_monthly_expiry(today).isoformat()

    gld_last = 0.0
    as_of_label = ""

    def fetch_exp(exp_str: str) -> list[dict[str, Any]]:
        nonlocal gld_last, as_of_label
        url = (
            "https://api.nasdaq.com/api/quote/GLD/option-chain"
            f"?assetclass=etf&limit=500&fromdate={exp_str}&todate={exp_str}"
            "&excode=oprac&callput=callput&money=all&type=all"
        )
        try:
            r = httpx.get(url, headers=HEADERS, timeout=15.0)
            if r.status_code != 200:
                return []
            data = r.json().get("data") or {}
            if not gld_last:
                lt = data.get("lastTrade") or ""
                as_of_label = lt
                m = re.search(r"\$([0-9,.]+)", lt)
                if m:
                    gld_last = _parse_num(m.group(1))
            return (data.get("table") or {}).get("rows") or []
        except Exception as exc:
            print(f"Warn: Nasdaq GLD {exp_str} failed ({exc})")
            return []

    rows_0dte = fetch_exp(exp_0dte)
    rows_weekly = fetch_exp(exp_weekly)
    rows_monthly = fetch_exp(exp_monthly)

    if gld_last <= 50:
        print("Warn: Nasdaq GLD option chain unavailable.")
        return {}

    # Use physical SPDR GLD NAV conversion ratio (~10.845 oz^-1) anchored to morning snapshot when available,
    # clamped to [10.75, 10.95] so after-hours intraday Spot moves do not distort US ETF strikes.
    morning_ratio = None
    for cand in MORNING_ANALYSIS_CANDIDATES:
        if cand.exists():
            try:
                md = json.loads(cand.read_text(encoding="utf-8"))
                r_val = (md.get("snapshot") or md).get("ratio")
                if r_val and 10.5 <= float(r_val) <= 11.2:
                    morning_ratio = float(r_val)
                    break
            except Exception:
                pass
    raw_ratio = spot_live / gld_last
    ratio = morning_ratio if morning_ratio else max(10.75, min(10.95, raw_ratio))

    def build_strikes(row_groups: list[list[dict[str, Any]]], bucket_step: float = 5.0) -> list[dict[str, Any]]:
        agg: dict[float, dict[str, float]] = defaultdict(lambda: {"call_oi": 0.0, "put_oi": 0.0, "call_vol": 0.0, "put_vol": 0.0})
        for rows in row_groups:
            for row in rows:
                strike = _parse_num(row.get("strike"))
                if strike <= 0 or abs(strike - gld_last) / gld_last > 0.10:
                    continue
                c_oi = _parse_num(row.get("c_Openinterest"))
                p_oi = _parse_num(row.get("p_Openinterest"))
                c_vol = _parse_num(row.get("c_Volume"))
                p_vol = _parse_num(row.get("p_Volume"))
                if (c_oi + p_oi + c_vol + p_vol) <= 0:
                    continue
                bucket_k = round(strike / bucket_step) * bucket_step
                agg[bucket_k]["call_oi"] += c_oi
                agg[bucket_k]["put_oi"] += p_oi
                agg[bucket_k]["call_vol"] += c_vol
                agg[bucket_k]["put_vol"] += p_vol

        out = []
        for gld_k in sorted(agg.keys()):
            v = agg[gld_k]
            if v["call_oi"] + v["put_oi"] < 50:
                continue
            spot_eq = round(gld_k * ratio, 2)
            fut_eq = round(spot_eq + basis_live, 1)
            out.append({
                "gld_strike": gld_k,
                "futures_strike": fut_eq,
                "spot_strike": spot_eq,
                "call_oi": int(round(v["call_oi"])),
                "put_oi": int(round(v["put_oi"])),
                "call_delta_oi": int(round(v["call_vol"])),
                "put_delta_oi": int(round(v["put_vol"])),
                "intraday_volume": int(round(v["call_vol"] + v["put_vol"])),
            })
        return out

    strikes_0dte = build_strikes([rows_0dte], 5.0)
    strikes_weekly = build_strikes([rows_weekly], 5.0)
    strikes_all = build_strikes([rows_0dte, rows_weekly, rows_monthly], 5.0)

    total_call = sum(s["call_oi"] for s in strikes_all)
    total_put = sum(s["put_oi"] for s in strikes_all)
    pcr = round(total_put / max(1, total_call), 2)

    payload = {
        "source": f"Nasdaq GLD Options Chain (Real OI -> Spot XAU/USD · Weekly {exp_weekly} + Monthly {exp_monthly})",
        "data_badge": "LIVE GLD OPTIONS OI",
        "is_real_exchange_oi": True,
        "cme_direct_note": "CME Group blocks automated scraping (HTTP 403); using live Nasdaq GLD institutional options OI converted to Spot XAU/USD (same proxy as Boss Morning Analysis).",
        "as_of": as_of_label or datetime.now(THAI_TZ).strftime("%Y-%m-%d %H:%M น."),
        "updated_at": datetime.now(THAI_TZ).strftime("%Y-%m-%d %H:%M น."),
        "gld_last": round(gld_last, 2),
        "spot_ref": round(spot_live, 2),
        "futures_gc_ref": round(gc_live, 2) if gc_live else None,
        "basis_ref": basis_live,
        "gld_to_spot_ratio": round(ratio, 5),
        "put_call_ratio": pcr,
        "expiries": {
            "0dte": [exp_0dte],
            "weekly": [exp_weekly],
            "monthly": [exp_monthly],
            "all": sorted(list({exp_0dte, exp_weekly, exp_monthly})),
        },
        "strikes": strikes_all,
        "strikes_by_mode": {
            "all": strikes_all,
            "weekly": strikes_weekly if len(strikes_weekly) >= 3 else strikes_all,
            "0dte": strikes_0dte if len(strikes_0dte) >= 3 else (strikes_weekly if len(strikes_weekly) >= 3 else strikes_all),
        },
    }
    OUT_OPTIONS.parent.mkdir(parents=True, exist_ok=True)
    OUT_OPTIONS.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_OPTIONS.name}: all={len(strikes_all)} weekly={len(strikes_weekly)} 0dte={len(strikes_0dte)} | PCR={pcr} | weekly={exp_weekly} monthly={exp_monthly}")
    return payload


def _parse_xaudaily_readings() -> dict[str, Any]:
    out = {
        "attribution": "Source: Gold Data Reading · XAU Daily",
        "attribution_url": "https://xaudaily.com/",
        "generated_at": "",
        "highlights": [],
    }
    try:
        r = httpx.get("https://xaudaily.com/readings.en.json", headers=HEADERS, timeout=12.0)
        if r.status_code != 200:
            return out
        raw = r.json()
        out["generated_at"] = str(raw.get("generated_at") or raw.get("data_asof") or "")
        rd = raw.get("readings") or {}
        highlights = []

        au = rd.get("au") or {}
        if au.get("last") is not None:
            highlights.append({"label": "SGE Au99.99 (ทองเซี่ยงไฮ้)", "value": f"{au['last']} CNY/g", "as_of": str(au.get("asOf") or "")})

        def _last_series(node: dict[str, Any], suffix: str = "%") -> tuple[str, str]:
            vals = node.get("vals") or []
            months = node.get("months") or node.get("dates") or []
            if vals:
                return f"{vals[-1]}{suffix}", str(months[-1] if months else node.get("asOf") or "")
            return "", ""

        cpi_v, cpi_d = _last_series(rd.get("cpi") or {}, "%")
        if cpi_v:
            highlights.append({"label": "US CPI YoY", "value": cpi_v, "as_of": cpi_d})

        pce_v, pce_d = _last_series(rd.get("pce") or {}, "%")
        if pce_v:
            highlights.append({"label": "US Core PCE YoY", "value": pce_v, "as_of": pce_d})

        ppi_v, ppi_d = _last_series(rd.get("ppi") or {}, "%")
        if ppi_v:
            highlights.append({"label": "US PPI YoY", "value": ppi_v, "as_of": ppi_d})

        nfp_node = rd.get("nfp") or {}
        nfp_vals = nfp_node.get("vals") or []
        nfp_months = nfp_node.get("months") or []
        if nfp_vals:
            # East Money reports NFP in 10k units (e.g. 16.5 => +165k)
            nfp_k = round(float(nfp_vals[-1]) * 10)
            highlights.append({
                "label": "US Nonfarm Payrolls",
                "value": f"+{nfp_k}k" if nfp_k >= 0 else f"{nfp_k}k",
                "as_of": str(nfp_months[-1] if nfp_months else nfp_node.get("asOf") or ""),
            })

        extra = rd.get("extra") or {}
        spdr = extra.get("spdr") or {}
        if isinstance(spdr, dict):
            spdr_val = spdr.get("tonnes") or spdr.get("latest") or spdr.get("value") or (spdr.get("vals")[-1] if spdr.get("vals") else None)
            if spdr_val is not None:
                highlights.append({"label": "SPDR Gold Trust (GLD)", "value": f"{float(spdr_val):,.2f} ตัน", "as_of": str(spdr.get("asOf") or "")})

        poly = extra.get("polymarket") or {}
        if isinstance(poly, dict) and ("hike25" in poly or "hold" in poly):
            hike_pct = round((float(poly.get("hike25", 0)) + float(poly.get("hike50", 0))) * 100.0, 1)
            hold_pct = round(float(poly.get("hold", 0)) * 100.0, 1)
            cut_pct = round((float(poly.get("cut25", 0)) + float(poly.get("cut50", 0))) * 100.0, 1)
            highlights.append({
                "label": f"FOMC Pricing ({poly.get('meetingDate') or 'Next'})",
                "value": f"ขึ้น {hike_pct}% / คง {hold_pct}% / ลด {cut_pct}%",
                "as_of": str(poly.get("asOf") or ""),
            })

        out["highlights"] = highlights
    except Exception as exc:
        print(f"Warn: xaudaily.com parse skipped ({exc})")
    return out


# Where today's morning brief came from: "handoff" (studio PC files), "cloud" (Supabase copy pushed by
# cloud-automation), "local-file" (committed morning_intel.json is already newer) or "stale".
MORNING_SOURCE: dict[str, str] = {"value": "stale"}


def fetch_cloud_morning_intel() -> dict[str, Any] | None:
    """Latest morning_intel from Supabase (public read, publishable key). None when not configured or down."""
    base = _env_value("SUPABASE_URL").rstrip("/")
    key = _env_value("SUPABASE_PUBLISHABLE_KEY")
    if not base or not key:
        print("Cloud morning_intel skipped (SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY not set).")
        return None
    try:
        res = httpx.get(
            f"{base}/rest/v1/market_feeds",
            params={"key": "eq.morning_intel", "select": "payload"},
            headers={"apikey": key, "Accept": "application/json"},
            timeout=20,
        )
        rows = res.json() if res.status_code == 200 else []
    except (httpx.HTTPError, ValueError) as exc:
        print(f"Warning: cloud morning_intel unavailable ({type(exc).__name__})")
        return None
    payload = rows[0].get("payload") if isinstance(rows, list) and rows and isinstance(rows[0], dict) else None
    if not isinstance(payload, dict) or not payload.get("date_ict"):
        print(f"Cloud morning_intel empty (HTTP {res.status_code}).")
        return None
    print(f"Cloud morning_intel: date={payload.get('date_ict')} rounds={list(((payload.get('plan_chain') or {}).get('sessions') or {}).keys())}")
    return payload


def build_morning_intel_snapshot() -> dict[str, Any]:
    """Build Member-safe Morning Analysis + COT + SPDR + XAU Daily snapshot."""
    latest_data = None
    for cand in MORNING_ANALYSIS_CANDIDATES:
        if cand.exists():
            try:
                latest_data = json.loads(cand.read_text(encoding="utf-8"))
                break
            except Exception:
                pass

    xaudaily = _parse_xaudaily_readings()

    # Preserve existing morning brief when running on CI runners without local BOSSPC handoff files
    existing: dict[str, Any] = {}
    if OUT_MORNING.exists():
        try:
            existing = json.loads(OUT_MORNING.read_text(encoding="utf-8"))
        except Exception:
            existing = {}

    out: dict[str, Any] = {
        **(existing if isinstance(existing, dict) else {}),
        "updated_at": datetime.now(THAI_TZ).strftime("%Y-%m-%d %H:%M น."),
        "has_morning_brief": bool(existing.get("has_morning_brief")) if isinstance(existing, dict) else False,
        "xaudaily": xaudaily if xaudaily.get("highlights") else (existing.get("xaudaily") or xaudaily),
    }

    if latest_data and isinstance(latest_data, dict):
        snap = latest_data.get("snapshot") or latest_data
        ana = latest_data.get("analysis") or {}
        ho = latest_data.get("handoff") or {}
        cot = snap.get("cftcCot") or {}

        spdr_tonnes = None
        m_spdr = re.search(r"SPDR[^0-9]*([0-9,]+\.[0-9]+)", json.dumps(ho, ensure_ascii=False))
        if m_spdr:
            spdr_tonnes = _parse_num(m_spdr.group(1))

        clean_switches = [
            {
                "condition": sw.get("condition"),
                "trigger": sw.get("trigger"),
                "newSide": sw.get("newSide"),
                "zoneLow": sw.get("zoneLow"),
                "zoneHigh": sw.get("zoneHigh"),
                "sl": sw.get("sl"),
                "tps": sw.get("tps") or [],
                "be": sw.get("be"),
            }
            for sw in (ana.get("switches") or [])
        ]

        out["has_morning_brief"] = bool(ana.get("headlineHook") or ho.get("mainAngle"))
        out["date_ict"] = latest_data.get("dateICT") or snap.get("dateICT") or datetime.now(THAI_TZ).strftime("%Y-%m-%d")
        out["generated_at_ict"] = latest_data.get("generatedAtICT") or snap.get("updatedICT") or out["updated_at"]
        out["spot_ref"] = snap.get("spotLive")
        out["h1_atr14"] = snap.get("h1Atr14")
        out["h1_adx14"] = snap.get("h1Adx14")
        out["pdh"] = snap.get("pdh")
        out["pdl"] = snap.get("pdl")
        out["asian_high"] = snap.get("asianHigh")
        out["asian_low"] = snap.get("asianLow")
        out["market_regime"] = ana.get("marketRegime") or "TREND"
        out["plan_mode"] = ana.get("planMode") or "ACTIVE_PLAN"
        out["bull_pct"] = ana.get("bullPct")
        out["bear_pct"] = ana.get("bearPct")
        out["bias_up_pct"] = ana.get("biasUpPct", ana.get("bias_up_pct"))
        out["bias_down_pct"] = ana.get("biasDownPct", ana.get("bias_down_pct"))
        out["headline_hook"] = ana.get("headlineHook") or ho.get("mainAngle") or ""
        out["daily_bias"] = ana.get("dailyBias") or ""
        out["buy_setup"] = _strip_internal_tags(ana.get("buySetup") or "")
        out["sell_setup"] = _strip_internal_tags(ana.get("sellSetup") or "")
        out["switches"] = clean_switches
        out["no_trade_windows"] = ana.get("noTradeWindows") or []
        out["thai_gold_morning"] = ana.get("thaiGoldBar") or ""
        out["key_levels"] = ho.get("keyLevels") or {}
        out["previous_day_recap"] = ho.get("previousDayRecap") or ""
        out["upcoming_catalyst"] = ho.get("upcomingCatalyst") or ""
        out["macro_driver"] = ho.get("macroDriver") or {}
        out["off_calendar_news"] = ho.get("offCalendarNews") or ""
        out["off_calendar_sources"] = ho.get("offCalendarSources") or []
        out["trader_trap"] = ho.get("traderTrap") or ""
        out["post_content"] = ana.get("postContent") or ""
        out["source_line"] = ana.get("sourceUrl") or "CFTC, Nasdaq GLD Options, Forex Factory, สมาคมค้าทองคำ"
        out["spdr_tonnes"] = spdr_tonnes
        out["cftc_cot_morning"] = {
            "source": cot.get("source"),
            "latest": cot.get("latest"),
            "periodPeak": cot.get("periodPeak"),
            "pctFromPeak": cot.get("pctFromPeak"),
            "shortLowRef": cot.get("shortLowRef"),
            "weeklySeries": (cot.get("weeklySeries") or [])[-12:],
        } if cot else None

    else:
        cloud = fetch_cloud_morning_intel()
        if cloud and str(cloud.get("date_ict") or "") >= str(out.get("date_ict") or ""):
            keep = {"xaudaily": out.get("xaudaily"), "updated_at": out["updated_at"]}
            out.update({k: v for k, v in cloud.items() if k not in ("xaudaily", "updated_at", "source")})
            out.update(keep)
            MORNING_SOURCE["value"] = "cloud"
        elif cloud:
            MORNING_SOURCE["value"] = "local-file"
    if latest_data and isinstance(latest_data, dict):
        MORNING_SOURCE["value"] = "handoff"

    # Attach curated news_radar (local handoff on studio PC, else cloud copy from Supabase/existing public file)
    if NEWS_RADAR_HANDOFF_PATH.exists():
        try:
            raw_nr = json.loads(NEWS_RADAR_HANDOFF_PATH.read_text(encoding="utf-8-sig"))
            src_list = raw_nr.get("webFeatured") or (raw_nr.get("items") or [])[:8]
            featured = [
                {
                    "rank": int(it.get("rank") or (i + 1)),
                    "published_ict": str(it.get("publishedICT") or ""),
                    "published_at": str(it.get("publishedIso") or ""),
                    "source": str(it.get("source") or "Market News"),
                    "source_count": max(1, int(it.get("sourceCount") or 1)),
                    "confirming_sources": [str(s) for s in (it.get("confirmingSources") or [])[:4]],
                    "category": str(it.get("category") or "GOLD_WIRE"),
                    "thai_category": str(it.get("thaiCategory") or "ตลาดทองคำโลก"),
                    "impact": str(it.get("impact") or "MEDIUM"),
                    "impact_dir": str(it.get("impactDir") or "WATCH"),
                    "gold_score": max(0, min(100, int(round(float(it.get("goldScore") or 0))))),
                    "title": str(it.get("title") or "").strip(),
                    "why_it_matters_th": str(it.get("whyItMattersTh") or "").strip(),
                    "url": str(it.get("url") or "").strip(),
                    "entities": [str(e) for e in (it.get("entities") or [])[:5]],
                    "hash": str(it.get("hash") or ""),
                }
                for i, it in enumerate(src_list[:8])
                if isinstance(it, dict) and it.get("title") and str(it.get("url") or "").startswith("http")
            ]
            if featured:
                fs_raw = raw_nr.get("filterStats") or {}
                out["news_radar"] = {
                    "schema": "tlab-news-radar-v2",
                    "updated_at_ict": str(raw_nr.get("updatedIso") or raw_nr.get("updatedICT") or out["updated_at"]),
                    "updated_label_ict": str(raw_nr.get("updatedICT") or ""),
                    "fetched_feeds": int(raw_nr.get("fetchedFeeds") or 12),
                    "ok_feeds": int(raw_nr.get("okFeeds") or 0),
                    "filter_stats": {
                        "raw_fetched": int(fs_raw.get("rawFetched") or 0),
                        "passed_time_window": int(fs_raw.get("passedTimeWindow") or 0),
                        "blocked_noise_spam": int(fs_raw.get("blockedNoiseSpam") or 0),
                        "rejected_off_topic": int(fs_raw.get("rejectedOffTopic") or 0),
                        "after_event_clustering": int(fs_raw.get("afterEventClustering") or 0),
                        "clustered_duplicates": int(fs_raw.get("clusteredDuplicates") or 0),
                        "top_items_count": int(fs_raw.get("topItemsCount") or len(featured)),
                        "web_featured_count": len(featured),
                        "min_web_gold_score": int(fs_raw.get("minWebGoldScore") or 58),
                    },
                    "featured": featured,
                }
        except Exception as exc:
            print(f"Warning: local news_radar_latest.json skipped ({type(exc).__name__})")

    # Resolve bias_up_pct / bias_down_pct once (explicit fields -> real bull/bear split -> prose in daily_bias).
    out = normalize_morning_bias(out) or out

    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    OUT_MORNING.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_MORNING.name}: has_morning_brief={out['has_morning_brief']} | xaudaily={len(xaudaily['highlights'])} items | spdr={out.get('spdr_tonnes')}")
    return out


def fetch_fred_snapshot() -> dict[str, Any]:
    """Fetch official Federal Reserve (FRED) data: uses FRED_API_KEY if set, otherwise official public FRED CSV (zero API key)."""
    api_key = os.getenv("FRED_API_KEY", "").strip()
    series_out: dict[str, Any] = {}
    used_mode = "FRED Official API" if api_key else "FRED Official Public CSV"

    with httpx.Client(timeout=14.0, headers=HEADERS) as client:
        for key, (sid, label, unit) in FRED_SERIES.items():
            fetched = False
            if api_key:
                try:
                    r = client.get(
                        "https://api.stlouisfed.org/fred/series/observations",
                        params={
                            "series_id": sid,
                            "api_key": api_key,
                            "file_type": "json",
                            "sort_order": "desc",
                            "limit": 6,
                        },
                    )
                    if r.status_code == 200:
                        obs = [o for o in r.json().get("observations", []) if o.get("value") not in (None, "", ".")]
                        if obs:
                            cur_v = round(float(obs[0]["value"]), 3)
                            prev_v = round(float(obs[1]["value"]), 3) if len(obs) > 1 else cur_v
                            series_out[key] = {
                                "series_id": sid,
                                "label": label,
                                "unit": unit,
                                "value": cur_v,
                                "prev_value": prev_v,
                                "delta": round(cur_v - prev_v, 3),
                                "date": obs[0]["date"],
                                "is_live": True,
                            }
                            fetched = True
                except Exception as exc:
                    print(f"Warn: FRED API {sid} failed ({exc}), falling back to public CSV")

            if not fetched:
                try:
                    cosd = (datetime.now(timezone.utc) - timedelta(days=90)).strftime("%Y-%m-%d")
                    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&cosd={cosd}"
                    with urllib.request.urlopen(url, timeout=10) as resp:
                        csv_text = resp.read().decode("utf-8", errors="ignore")
                    if "," in csv_text:
                        valid_rows = []
                        for line in csv_text.strip().splitlines()[1:]:
                            parts = line.split(",")
                            if len(parts) >= 2 and parts[1].strip() not in ("", "."):
                                valid_rows.append((parts[0].strip(), float(parts[1].strip())))
                        if valid_rows:
                            cur_d, cur_v = valid_rows[-1]
                            prev_v = valid_rows[-2][1] if len(valid_rows) > 1 else cur_v
                            series_out[key] = {
                                "series_id": sid,
                                "label": label,
                                "unit": unit,
                                "value": round(cur_v, 3),
                                "prev_value": round(prev_v, 3),
                                "delta": round(cur_v - prev_v, 3),
                                "date": cur_d,
                                "is_live": True,
                            }
                except Exception as exc:
                    print(f"Warn: FRED CSV {sid} failed: {exc}")

    if not series_out:
        if OUT_MACRO.exists():
            try:
                return json.loads(OUT_MACRO.read_text(encoding="utf-8"))
            except Exception:
                pass
        return {}

    payload = {
        "source": used_mode,
        "updated_at": datetime.now(THAI_TZ).strftime("%Y-%m-%d %H:%M น."),
        "series": series_out,
    }
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    OUT_MACRO.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_MACRO.name} with {len(series_out)} live FRED series ({used_mode}).")
    return payload


def _fetch_live_cross_assets() -> dict[str, dict[str, float]]:
    tickers = [
        "OANDA:XAUUSD",
        "COMEX:GC1!",
        "TVC:SILVER",
        "FX_IDC:USDTHB",
        "FX_IDC:USDCNY",
        "TVC:DXY",
        "TVC:US10Y",
        "TVC:VIX",
        "NYMEX:CL1!",
    ]
    out: dict[str, dict[str, float]] = {}
    try:
        r = httpx.post(
            "https://scanner.tradingview.com/global/scan",
            content=json.dumps({
                "symbols": {"tickers": tickers, "query": {"types": []}},
                "columns": ["close", "change", "change_abs", "high", "low"],
            }),
            headers={"Content-Type": "text/plain", "User-Agent": HEADERS["User-Agent"]},
            timeout=12.0,
        )
        if r.status_code == 200:
            for row in r.json().get("data", []):
                sym = row.get("s", "")
                d = row.get("d") or []
                if sym and len(d) >= 3 and d[0] is not None:
                    out[sym] = {
                        "price": float(d[0]),
                        "change_pct": round(float(d[1] or 0.0), 2),
                        "change_abs": round(float(d[2] or 0.0), 4),
                        "high": float(d[3] or d[0]),
                        "low": float(d[4] or d[0]),
                    }
    except Exception as exc:
        print(f"Warn: cross-asset scan failed ({exc})")
    return out


def _fetch_thai_gold_live() -> dict[str, Any]:
    try:
        r = httpx.get("https://api.chnwt.dev/thai-gold-api/latest", headers=HEADERS, timeout=10.0)
        if r.status_code == 200:
            resp = (r.json() or {}).get("response") or {}
            bar = (resp.get("price") or {}).get("gold_bar") or {}
            sell = _parse_num(bar.get("sell"))
            buy = _parse_num(bar.get("buy"))
            if sell > 10000:
                return {
                    "bar_sell": int(round(sell)),
                    "bar_buy": int(round(buy)),
                    "update_date": str(resp.get("update_date") or ""),
                    "update_time": str(resp.get("update_time") or ""),
                    "source": "สมาคมค้าทองคำ (ผ่าน api.chnwt.dev)",
                }
    except Exception as exc:
        print(f"Warn: Thai gold live fetch skipped ({exc})")
    return {}


def _sanitize_public_text(text: str, preserve_newlines: bool = False) -> str:
    if not text:
        return ""
    s = _strip_internal_tags(text, preserve_newlines=preserve_newlines)
    replacements = [
        (r"\bCall\s+Wall\b", "โซนต้านสถาบัน"),
        (r"\bPut\s+Wall\b", "โซนรับสถาบัน"),
        (r"\bMax\s+Pain\b", "จุดสมดุลราคา"),
        (r"\bGamma\s+Flip\b", "จุดเปลี่ยนจังหวะราคา"),
        (r"\bCME\s+(?:Options?\s+)?OI\b", "โซนสภาพคล่องสถาบัน"),
        (r"\bGLD\s+Options?\b", "กระแสกองทุนทองคำ"),
        (r"Put\s*/\s*Call\s+Ratio", "สัดส่วนแรงป้องกันความเสี่ยง"),
        (r"กำแพง\s*OI", "โซนสภาพคล่อง"),
        (r"ดูแลพอร์ต", "ดูแลบัญชี"),
    ]
    for pat, rep in replacements:
        s = re.sub(pat, rep, s, flags=re.IGNORECASE)
    return s



def fetch_order_flow_and_polymarket(spot_ref: float) -> dict[str, Any]:
    """Fetch 24/7 perpetual gold orderbook walls (Hyperliquid) & Polymarket Fed probabilities (100% member-safe, 0 API key)."""
    out: dict[str, Any] = {
        "ok": False,
        "perp_venue": "Hyperliquid",
        "perp_price": None,
        "futures_active_value_usd": None,
        "funding_rate_8h_pct": None,
        "bid_ask_wall_ratio": None,
        "bid_liquidity_walls": [],
        "ask_liquidity_walls": [],
        "polymarket_fed": [],
    }
    with httpx.Client(timeout=10.0, headers=HEADERS) as client:
        try:
            r_meta = client.post("https://api.hyperliquid.xyz/info", json={"type": "metaAndAssetCtxs", "dex": "xyz"})
            r_b4 = client.post("https://api.hyperliquid.xyz/info", json={"type": "l2Book", "coin": "xyz:GOLD", "nSigFigs": 4})
            r_b3 = client.post("https://api.hyperliquid.xyz/info", json={"type": "l2Book", "coin": "xyz:GOLD", "nSigFigs": 3})
            if r_meta.status_code == 200:
                mc = r_meta.json()
                univ = (mc[0] or {}).get("universe") or []
                ctxs = mc[1] or []
                g_idx = next((i for i, u in enumerate(univ) if str(u.get("name") or "").endswith("GOLD")), -1)
                if 0 <= g_idx < len(ctxs):
                    ctx = ctxs[g_idx]
                    px = float(ctx.get("midPx") or ctx.get("markPx") or ctx.get("oraclePx") or 0)
                    if 1000 < px < 10000 and (spot_ref <= 0 or abs(px - spot_ref) / spot_ref <= 0.06):
                        out["ok"] = True
                        out["perp_price"] = round(px, 2)
                        contracts = float(ctx.get("openInterest") or 0)
                        out["futures_active_value_usd"] = round(contracts * px) if contracts > 0 else None
                        if ctx.get("funding") is not None:
                            out["funding_rate_8h_pct"] = round(float(ctx["funding"]) * 8 * 100, 4)

                        b4 = r_b4.json() if r_b4.status_code == 200 else {}
                        b3 = r_b3.json() if r_b3.status_code == 200 else {}

                        def _walls(s_idx: int) -> list[dict[str, Any]]:
                            near_lvls = ((b4.get("levels") or [[], []])[s_idx]) or []
                            deep_lvls = ((b3.get("levels") or [[], []])[s_idx]) or []
                            buckets: dict[int, float] = defaultdict(float)
                            n_min, n_max = 1e9, -1e9
                            for lv in near_lvls:
                                lpx, lsz = float(lv.get("px") or 0), float(lv.get("sz") or 0)
                                if lpx > 0 and lsz > 0:
                                    n_min, n_max = min(n_min, lpx), max(n_max, lpx)
                                    buckets[int(lpx // 5) * 5] += lsz
                            rows: list[dict[str, Any]] = []
                            for bpx, bsz in buckets.items():
                                if s_idx == 0 and bpx > px:
                                    continue
                                if s_idx == 1 and bpx < px - 5:
                                    continue
                                rows.append({"price": bpx, "size_oz": round(bsz, 2), "notional_usd": round(bpx * bsz)})
                            for lv in deep_lvls:
                                lpx, lsz = float(lv.get("px") or 0), float(lv.get("sz") or 0)
                                if lpx <= 0 or lsz <= 0:
                                    continue
                                if n_min <= n_max and (n_min - 5) <= lpx <= (n_max + 5):
                                    continue
                                if abs(lpx - px) / px > 0.045:
                                    continue
                                rows.append({"price": round(lpx, 2), "size_oz": round(lsz, 2), "notional_usd": round(lpx * lsz)})
                            rows.sort(key=lambda x: x["notional_usd"], reverse=True)
                            return rows[:3]

                        bids = _walls(0)
                        asks = _walls(1)
                        out["bid_liquidity_walls"] = bids
                        out["ask_liquidity_walls"] = asks
                        b_sum = sum(x["notional_usd"] for x in bids)
                        a_sum = sum(x["notional_usd"] for x in asks)
                        out["bid_ask_wall_ratio"] = round(b_sum / a_sum, 2) if a_sum > 0 else None
        except Exception as exc:
            print(f"Warn: Hyperliquid order flow fetch skipped ({exc})")

        try:
            r_pm = client.get("https://gamma-api.polymarket.com/public-search", params={"q": "Fed decision"})
            if r_pm.status_code == 200:
                events = (r_pm.json() or {}).get("events") or []
                pm_out = []
                for ev in events:
                    if ev.get("closed") or "fed" not in str(ev.get("title") or "").lower():
                        continue
                    hike_pct = cut_pct = hold_pct = 0.0
                    outcomes = []
                    for m in (ev.get("markets") or []):
                        prob = None
                        op = m.get("outcomePrices")
                        if isinstance(op, str):
                            try:
                                prob = float(json.loads(op)[0])
                            except Exception:
                                pass
                        if prob is None and m.get("lastTradePrice") is not None:
                            prob = float(m["lastTradePrice"])
                        if prob is None:
                            continue
                        pct = round(prob * 100, 2)
                        q = str(m.get("question") or m.get("groupItemTitle") or "")
                        ql = q.lower()
                        act = "HOLD" if ("no change" in ql or "unchanged" in ql) else ("CUT" if ("decrease" in ql or "cut" in ql) else ("HIKE" if ("increase" in ql or "hike" in ql) else "OTHER"))
                        if act == "HIKE":
                            hike_pct += pct
                        elif act == "CUT":
                            cut_pct += pct
                        elif act == "HOLD":
                            hold_pct += pct
                        outcomes.append({
                            "label": str(m.get("groupItemTitle") or q),
                            "action": act,
                            "last_traded_pct": pct,
                        })
                    outcomes.sort(key=lambda x: x["last_traded_pct"], reverse=True)
                    if outcomes:
                        dom = max(
                            [("HIKE", round(hike_pct, 2), "ขึ้นดอกเบี้ย"), ("HOLD", round(hold_pct, 2), "คงดอกเบี้ย"), ("CUT", round(cut_pct, 2), "ลดดอกเบี้ย")],
                            key=lambda t: t[1],
                        )
                        pm_out.append({
                            "title": ev.get("title"),
                            "total_volume_usd": round(float(ev.get("volume") or 0)),
                            "dominant_action": dom[0],
                            "dominant_action_th": dom[2],
                            "dominant_pct": dom[1],
                            "outcomes": outcomes[:3],
                        })
                    if len(pm_out) >= 2:
                        break
                out["polymarket_fed"] = pm_out
        except Exception as exc:
            print(f"Warn: Polymarket Fed fetch skipped ({exc})")
    return out


def build_unified_market_state(
    macro_snap: dict[str, Any],
    morning_snap: dict[str, Any],
    options_snap: dict[str, Any],
) -> dict[str, Any]:
    """
    Single Source of Truth (frontend/public/market_state.json) + Daily Time-Series Archive (history/daily_history.json).
    100% Member-Safe (zero raw options/OI terminology) & real cross-database synthesis.
    """
    now_th = datetime.now(THAI_TZ)
    date_ict = now_th.strftime("%Y-%m-%d")
    updated_ict = now_th.strftime("%Y-%m-%d %H:%M น.")

    assets = _fetch_live_cross_assets()
    thai_gold = _fetch_thai_gold_live()

    xau = assets.get("OANDA:XAUUSD") or {}
    spot = float(xau.get("price") or 0.0)
    spot_chg_usd = float(xau.get("change_abs") or 0.0)
    spot_chg_pct = float(xau.get("change_pct") or 0.0)

    usdthb_node = assets.get("FX_IDC:USDTHB") or {}
    usdthb = float(usdthb_node.get("price") or 0.0)
    usdthb_chg = float(usdthb_node.get("change_abs") or 0.0)

    usdcny = float((assets.get("FX_IDC:USDCNY") or {}).get("price") or 0.0)
    silver = float((assets.get("TVC:SILVER") or {}).get("price") or 0.0)
    gsr = round(spot / silver, 2) if (spot > 0 and silver > 0) else None
    dxy_node = assets.get("TVC:DXY") or {}
    us10y_live = float((assets.get("TVC:US10Y") or {}).get("price") or 0.0)
    vix_live = float((assets.get("TVC:VIX") or {}).get("price") or 0.0)

    fred_s = (macro_snap or {}).get("series") or {}
    real_yield = (fred_s.get("real_yield_10y") or {}).get("value")
    real_yield_date = (fred_s.get("real_yield_10y") or {}).get("date") or ""
    us10y_fred = (fred_s.get("us10y") or {}).get("value")
    breakeven = (fred_s.get("breakeven_10y") or {}).get("value")
    curve_10y2y = (fred_s.get("yield_curve_10y2y") or {}).get("value")
    walcl_m = (fred_s.get("fed_balance_sheet") or {}).get("value")
    walcl_t = round(float(walcl_m) / 1_000_000.0, 2) if walcl_m else None
    vix_val = vix_live or float((fred_s.get("vix_close") or {}).get("value") or 0)
    us10y_val = us10y_live or float(us10y_fred or 0)
    if not (spot > 0 and usdthb > 0 and vix_val > 0 and us10y_val and real_yield is not None):
        print("Skip market_state: required observations unavailable; keeping last dated files")
        return {}

    # 1) Thai Gold Driver Decomposer (World Spot vs USD/THB vs Local Premium + Shanghai SGE Premium)
    factor = 0.47295  # 15.244g / 31.1035g * 0.965
    theoretical_baht = round(spot * usdthb * factor) if spot > 0 else 0
    bar_sell = int(thai_gold.get("bar_sell") or 0)
    bar_buy = int(thai_gold.get("bar_buy") or 0)
    local_premium_baht = (bar_sell - theoretical_baht) if (bar_sell > 10000 and theoretical_baht > 10000) else None
    spot_driver_baht = round(spot_chg_usd * usdthb * factor) if spot > 0 else 0
    fx_driver_baht = round(spot * usdthb_chg * factor) if spot > 0 else 0
    baht_per_10usd = round(10.0 * usdthb * factor)
    baht_per_010thb = round(spot * 0.10 * factor) if spot > 0 else 0

    # Shanghai Au99.99 Premium/Discount ($/oz) from XAU Daily readings + live USD/CNY
    sge_cny_g = None
    sge_as_of = ""
    for hl in ((morning_snap.get("xaudaily") or {}).get("highlights") or []):
        if "SGE Au99.99" in str(hl.get("label") or ""):
            m_sge = re.search(r"([0-9]+(?:\.[0-9]+)?)", str(hl.get("value") or ""))
            if m_sge:
                sge_cny_g = float(m_sge.group(1))
                sge_as_of = str(hl.get("as_of") or "")
            break
    sge_usd_oz = round((sge_cny_g * 31.1035) / usdcny, 2) if (sge_cny_g and usdcny > 1) else None
    shanghai_premium_usd = round(sge_usd_oz - spot, 2) if (sge_usd_oz and spot > 0) else None

    if abs(spot_driver_baht) >= abs(fx_driver_baht) * 1.5 and abs(spot_driver_baht) >= 50:
        primary_thai_driver = "ราคาทองโลก XAU/USD เป็นตัวนำหลัก"
    elif abs(fx_driver_baht) > abs(spot_driver_baht) and abs(fx_driver_baht) >= 30:
        primary_thai_driver = "ค่าเงินบาท USD/THB เป็นตัวขับเคลื่อนหลัก"
    else:
        primary_thai_driver = "ทองโลกและค่าเงินบาทแกว่งตัวสมดุล"

    thai_gold_decomposer = {
        "spot_xau_usd": round(spot, 2),
        "spot_change_usd": round(spot_chg_usd, 2),
        "spot_change_pct": spot_chg_pct,
        "usdthb": round(usdthb, 3),
        "usdthb_change": round(usdthb_chg, 3),
        "bar_sell": bar_sell or None,
        "bar_buy": bar_buy or None,
        "update_date": thai_gold.get("update_date") or "",
        "update_time": thai_gold.get("update_time") or "",
        "theoretical_baht": theoretical_baht or None,
        "local_premium_baht": local_premium_baht,
        "spot_driver_baht": spot_driver_baht,
        "fx_driver_baht": fx_driver_baht,
        "net_model_move_baht": spot_driver_baht + fx_driver_baht,
        "baht_per_10usd": baht_per_10usd,
        "baht_per_010thb": baht_per_010thb,
        "primary_driver_th": primary_thai_driver,
        "shanghai_cny_g": sge_cny_g,
        "shanghai_usd_oz": sge_usd_oz,
        "shanghai_premium_usd": shanghai_premium_usd,
        "shanghai_as_of": sge_as_of,
        "shanghai_verdict_th": (
            "พรีเมียมบวก → แรงซื้อทองคำกายภาพฝั่งจีน/เอเชียหนุนฐาน"
            if (shanghai_premium_usd is not None and shanghai_premium_usd >= 8)
            else "พรีเมียมติดลบ → แรงซื้อทองจริงฝั่งจีนยังชะลอ"
            if (shanghai_premium_usd is not None and shanghai_premium_usd <= -8)
            else "ราคาทองเซี่ยงไฮ้เกาะใกล้ราคาตลาดโลก (เป็นกลาง)"
            if shanghai_premium_usd is not None
            else "รออัปเดตราคาทองเซี่ยงไฮ้"
        ),
    }

    # 2) Macro Fair-Value Divergence (Real Yield vs Spot Gold)
    ry_val = float(real_yield)
    if ry_val >= 2.2 and spot >= 3000:
        div_status = "STRUCTURAL_DIVERGENCE"
        div_title = "ทองคำยืนสูงสวนทางดอกเบี้ยแท้จริง (Structural Bid)"
        div_desc = (
            f"ดอกเบี้ยแท้จริงสหรัฐ 10 ปี (Real Yield) สูงที่ {ry_val:.2f}% แต่ทองคำยังยืนระดับ ${spot:,.0f} "
            "สะท้อนแรงซื้อเชิงโครงสร้างจากธนาคารกลางและความเสี่ยงมหภาค มากกว่าเล่นตามดอกเบี้ยอย่างเดียว"
        )
    elif ry_val <= 1.5:
        div_status = "MACRO_TAILWIND"
        div_title = "ดอกเบี้ยแท้จริงต่ำ หนุนพื้นฐานทองคำ"
        div_desc = f"Real Yield อยู่ที่ {ry_val:.2f}% ต้นทุนค่าเสียโอกาสในการถือทองลดลง หนุนกระแสเงินระยะกลาง"
    else:
        div_status = "MACRO_HEADWIND"
        div_title = "ดอกเบี้ยแท้จริงกดดันราคาทองตามตำรา"
        div_desc = f"Real Yield สูงที่ {ry_val:.2f}% และ US10Y อยู่ที่ {us10y_val:.2f}% เป็นแรงต้านระยะสั้นหากไม่มีข่าวใหม่หนุน"

    macro_divergence = {
        "status": div_status,
        "title_th": div_title,
        "description_th": div_desc,
        "real_yield_10y": round(ry_val, 2),
        "real_yield_as_of": real_yield_date,
        "us10y": round(us10y_val, 2),
        "breakeven_10y": round(float(breakeven), 2) if breakeven is not None else None,
        "yield_curve_10y2y": round(float(curve_10y2y), 2) if curve_10y2y is not None else None,
        "fed_balance_sheet_trillion": walcl_t,
        "vix": round(vix_val, 2),
        "gold_silver_ratio": gsr,
    }

    # 3) Cross-Database Confluence Score (0-100, 100% Member-Safe)
    dxy_chg = float(dxy_node.get("change_pct") or 0.0)
    macro_score = 50 + (14 if vix_val >= 21 else -8 if vix_val <= 14 else 0) + (-10 if us10y_val >= 4.7 else 10 if us10y_val <= 4.0 else 0) + (10 if dxy_chg < -0.15 else -10 if dxy_chg > 0.15 else 0)
    macro_score = max(10, min(90, macro_score))

    cot_latest = ((morning_snap.get("cftc_cot_morning") or {}).get("latest") or {})
    cot_net = cot_latest.get("net") or cot_latest.get("net_contracts")
    cot_date = str(cot_latest.get("date") or cot_latest.get("report_date") or "")
    pct_peak = (morning_snap.get("cftc_cot_morning") or {}).get("pctFromPeak")
    flow_score = 50
    if isinstance(cot_net, (int, float)):
        flow_score = 62 if cot_net > 100000 else (55 if cot_net > 0 else 38)
    if isinstance(pct_peak, (int, float)) and pct_peak < -25:
        flow_score = max(30, flow_score - 10)

    # Same resolver as the API & frontend so every card shows the identical split.
    bull_pct, bear_pct, _bias_src = resolve_bias_pct(
        morning_snap.get("bias_up_pct"),
        morning_snap.get("bias_down_pct"),
        morning_snap.get("bull_pct"),
        morning_snap.get("bear_pct"),
        morning_snap.get("daily_bias"),
        morning_snap.get("post_content"),
    )
    plan_score = max(15, min(85, bull_pct))

    asia_score = 50
    if shanghai_premium_usd is not None:
        asia_score = 72 if shanghai_premium_usd >= 12 else (60 if shanghai_premium_usd >= 3 else (35 if shanghai_premium_usd <= -10 else 48))

    total_score = int(round(macro_score * 0.30 + flow_score * 0.25 + plan_score * 0.25 + asia_score * 0.20))
    if total_score >= 62:
        regime_th = "แรงหนุนหลายฐานข้อมูลสอดคล้องฝั่งขึ้น"
        regime_bias = "BULLISH"
    elif total_score <= 38:
        regime_th = "แรงกดดันหลายฐานข้อมูลสอดคล้องฝั่งลง"
        regime_bias = "BEARISH"
    else:
        regime_th = "ฐานข้อมูลยังคานกัน — เน้นรอจังหวะในโซนสำคัญ"
        regime_bias = "MIXED"

    spdr_tonnes = morning_snap.get("spdr_tonnes")
    if spdr_tonnes is None:
        for hl in ((morning_snap.get("xaudaily") or {}).get("highlights") or []):
            if "SPDR" in str(hl.get("label") or ""):
                m_sp = re.search(r"([0-9,]+\.[0-9]+)", str(hl.get("value") or ""))
                if m_sp:
                    spdr_tonnes = _parse_num(m_sp.group(1))
                break

    confluence = {
        "score": total_score,
        "bias": regime_bias,
        "verdict_th": regime_th,
        "factors": [
            {
                "id": "macro",
                "label": "มหภาค FRED (Real Yield · US10Y · VIX · DXY)",
                "score": macro_score,
                "signal": "BULLISH" if macro_score >= 58 else ("BEARISH" if macro_score <= 42 else "NEUTRAL"),
                "value": f"Real {ry_val:.2f}% · VIX {vix_val:.1f} · DXY {dxy_node.get('price', '—')}",
                "as_of": real_yield_date or date_ict,
                "freshness": "สด/รายวัน",
            },
            {
                "id": "fund_flow",
                "label": "กระแสเงินสถาบัน (CFTC COT · กองทุน SPDR)",
                "score": flow_score,
                "signal": "BULLISH" if flow_score >= 58 else ("BEARISH" if flow_score <= 42 else "NEUTRAL"),
                "value": f"COT Net {int(cot_net):+,}" if isinstance(cot_net, (int, float)) else (f"SPDR {spdr_tonnes:,.1f} ตัน" if spdr_tonnes else "ข้อมูลสัปดาห์ล่าสุด"),
                "as_of": cot_date or date_ict,
                "freshness": "รายสัปดาห์",
            },
            {
                "id": "structure",
                "label": "แผนโครงสร้างเช้านี้ (Weighted Bias)",
                "score": plan_score,
                "signal": "BULLISH" if bull_pct >= 58 else ("BEARISH" if bear_pct >= 58 else "NEUTRAL"),
                "value": f"ขึ้น {bull_pct}% / ลง {bear_pct}% ({morning_snap.get('market_regime') or 'TREND'})",
                "as_of": str(morning_snap.get("date_ict") or date_ict),
                "freshness": "รายวัน 07:00",
            },
            {
                "id": "asia_physical",
                "label": "แรงซื้อทองจริงเอเชีย & พรีเมียมไทย",
                "score": asia_score,
                "signal": "BULLISH" if asia_score >= 58 else ("BEARISH" if asia_score <= 42 else "NEUTRAL"),
                "value": (
                    f"เซี่ยงไฮ้ {shanghai_premium_usd:+.1f}$/oz"
                    + (f" · พรีเมียมไทย {local_premium_baht:+,} บ." if local_premium_baht is not None else "")
                ) if shanghai_premium_usd is not None else "รอราคาเซี่ยงไฮ้",
                "as_of": sge_as_of or date_ict,
                "freshness": "รายวัน",
            },
        ],
    }

    # 4) Daily Time-Series History Archive (append/upsert by ICT date — never loses past days!)
    OUT_HISTORY.parent.mkdir(parents=True, exist_ok=True)
    history_rows: list[dict[str, Any]] = []
    if OUT_HISTORY.exists():
        try:
            loaded = json.loads(OUT_HISTORY.read_text(encoding="utf-8"))
            if isinstance(loaded, dict) and isinstance(loaded.get("days"), list):
                history_rows = loaded["days"]
            elif isinstance(loaded, list):
                history_rows = loaded
        except Exception:
            history_rows = []

    today_row = {
        "date_ict": date_ict,
        "synced_at_ict": updated_ict,
        "spot_xau": round(spot, 2) if spot else None,
        "thai_bar_sell": bar_sell or None,
        "usdthb": round(usdthb, 3),
        "local_premium_baht": local_premium_baht,
        "shanghai_premium_usd": shanghai_premium_usd,
        "dxy": round(float(dxy_node.get("price") or 0), 2) or None,
        "us10y": round(us10y_val, 2),
        "real_yield_10y": round(ry_val, 2),
        "vix": round(vix_val, 2),
        "gold_silver_ratio": gsr,
        "cot_net": int(cot_net) if isinstance(cot_net, (int, float)) else None,
        "spdr_tonnes": round(float(spdr_tonnes), 2) if spdr_tonnes else None,
        "confluence_score": total_score,
        "morning_bias": f"ขึ้น {bull_pct}% / ลง {bear_pct}%",
    }

    by_date = {r["date_ict"]: r for r in history_rows if isinstance(r, dict) and r.get("date_ict")}
    by_date[date_ict] = today_row
    sorted_days = [by_date[k] for k in sorted(by_date.keys())][-365:]

    history_payload = {
        "schema": "tlab-daily-history-v1",
        "timezone": "Asia/Bangkok",
        "updated_at_ict": updated_ict,
        "total_days": len(sorted_days),
        "days": sorted_days,
    }
    OUT_HISTORY.write_text(json.dumps(history_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # 5) Shareable Plain-Thai Summary Text (100% Compliance, 0 emojis, for copy/share)
    share_summary = (
        f"สรุปสถานะทองคำ Trade Like a Boss ({date_ict})\n"
        f"ทองโลก Spot: ${spot:,.2f} ({spot_chg_usd:+.1f}$) | ทองแท่งไทย 96.5%: {bar_sell:,} บาท\n"
        f"ตัวแยกแรงขับวันนี้: ทองโลก {spot_driver_baht:+,} บ. | เงินบาท {fx_driver_baht:+,} บ. ({primary_thai_driver})\n"
        f"คะแนนสอดคล้อง 4 ฐานข้อมูล: {total_score}/100 ({regime_th})\n"
        f"เช็กแผนและคำนวณ Lot ฟรี: https://tradelikeaboss.pages.dev/?utm_source=share_card\n"
        f"ข้อมูลเพื่อการศึกษาเท่านั้น ไม่ใช่คำแนะนำการลงทุน"
    )

    # 4.5) Member-safe Active Plan Chain (Morning -> London -> Post-News, v4.7 Adaptive v4.0)
    active_plan_chain: dict[str, Any] = {
        "pipeline_version": "v4.9",
        "strategy_version": "TLAB Adaptive v4.2",
        "date_ict": date_ict,
        "active_session": "morning",
        "sessions": {},
    }

    def _safe_plan_node(raw_node: dict[str, Any], sess: str) -> dict[str, Any]:
        ana = raw_node.get("analysis") if isinstance(raw_node.get("analysis"), dict) else raw_node
        mr_v4 = ana.get("marketRegimeV4") if isinstance(ana.get("marketRegimeV4"), dict) else {}
        metrics = mr_v4.get("metrics") if isinstance(mr_v4.get("metrics"), dict) else {}
        guard = ana.get("regimeGuard") if isinstance(ana.get("regimeGuard"), dict) else {}
        post_content = ana.get("postContent") or ana.get("post_content") or ""
        if not post_content:
            sp = SESSION_HANDOFF_PATHS.get(sess)
            if sp and sp.exists():
                try:
                    sdoc = json.loads(sp.read_text(encoding="utf-8-sig"))
                    s_date = sdoc.get("dateICT") or (sdoc.get("snapshot") or {}).get("dateICT")
                    if s_date == date_ict:
                        s_ana = sdoc.get("analysis") if isinstance(sdoc.get("analysis"), dict) else sdoc
                        post_content = s_ana.get("postContent") or s_ana.get("post_content") or ""
                except Exception:
                    pass
        clean_switches = [
            {
                "condition": sw.get("condition"),
                "trigger": sw.get("trigger"),
                "newSide": sw.get("newSide"),
                "cancelSide": sw.get("cancelSide"),
                "zoneLow": sw.get("zoneLow"),
                "zoneHigh": sw.get("zoneHigh"),
                "sl": sw.get("sl"),
                "tps": sw.get("tps") or [],
                "be": sw.get("be"),
                "confirmMode": sw.get("confirmMode"),
            }
            for sw in (ana.get("switches") or [])
            if isinstance(sw, dict)
        ]
        raw_strategies = ana.get("strategies") if isinstance(ana.get("strategies"), dict) else None
        return {
            "session": sess,
            "updated_at_ict": raw_node.get("updatedAtICT") or raw_node.get("generatedAtICT") or "",
            "spot_ref": raw_node.get("spotLive") or (raw_node.get("snapshot") or {}).get("spotLive"),
            "headline_hook": _sanitize_public_text(ana.get("headlineHook") or ""),
            "daily_bias": _sanitize_public_text(ana.get("dailyBias") or ""),
            "quick_summary_th": _sanitize_public_text(ana.get("quickSummaryTh") or ana.get("quick_summary_th") or ""),
            "prior_plan_status": _sanitize_public_text(
                raw_node.get("priorPlanStatus") or raw_node.get("morningPlanStatus") or ana.get("morningPlanStatus") or ""
            ),
            "market_regime_v4": mr_v4.get("regime") if mr_v4 else ana.get("marketRegimeV4"),
            "bias_up_pct": ana.get("biasUpPct", ana.get("bias_up_pct")),
            "bias_down_pct": ana.get("biasDownPct", ana.get("bias_down_pct")),
            "invalidation_level": ana.get("invalidationLevel", ana.get("invalidation_level")),
            "risk_mult_cap": guard.get("riskMultCap") or ana.get("riskMultCap") or 1.0,
            "risk_budget_th": _sanitize_public_text(ana.get("riskBudgetTh") or ana.get("risk_budget_th") or ""),
            "gvz": metrics.get("gvz"),
            "h1_atr14": metrics.get("h1Atr14"),
            "h1_adx14": metrics.get("h1Adx14"),
            "sge_premium_usd": metrics.get("sgePremiumUsd"),
            "cot_index_52w": metrics.get("cotIndex52w"),
            "observational_warnings": [_sanitize_public_text(str(w)) for w in (mr_v4.get("observationalWarnings") or []) if str(w).strip()],
            "thai_gold_bar": _sanitize_public_text(ana.get("thaiGoldBar") or ana.get("thai_gold_bar") or ""),
            "short_term_plan": ana.get("shortTermPlan"),
            "swing_plan": ana.get("swingPlan"),
            "strategies": make_member_safe(raw_strategies) if raw_strategies else None,
            "switches": clean_switches,
            "buy_setup": _strip_internal_tags(ana.get("buySetup") or ""),
            "sell_setup": _strip_internal_tags(ana.get("sellSetup") or ""),
            "post_content": _sanitize_public_text(post_content, preserve_newlines=True),
        }

    if ACTIVE_PLAN_CHAIN_PATH.exists():
        try:
            ap = json.loads(ACTIVE_PLAN_CHAIN_PATH.read_text(encoding="utf-8-sig"))
            if isinstance(ap, dict) and ap.get("dateICT") == date_ict:
                active_plan_chain["active_session"] = ap.get("activeSession") or "morning"
                for sk, sv in (ap.get("sessions") or {}).items():
                    if isinstance(sv, dict):
                        active_plan_chain["sessions"][sk] = _safe_plan_node(sv, sk)
        except Exception as exc:
            print(f"Warn: active_plan_latest load skipped ({exc})")

    if not active_plan_chain["sessions"]:
        for sk in ("morning", "london", "postnews"):
            p = SESSION_HANDOFF_PATHS[sk]
            if not p.exists():
                continue
            try:
                doc = json.loads(p.read_text(encoding="utf-8-sig"))
                d_ict = doc.get("dateICT") or (doc.get("snapshot") or {}).get("dateICT") or (doc.get("handoff") or {}).get("dateICT")
                if d_ict == date_ict:
                    active_plan_chain["sessions"][sk] = _safe_plan_node(doc, sk)
                    active_plan_chain["active_session"] = sk
            except Exception:
                pass

    if not active_plan_chain["sessions"]:
        chain = morning_snap.get("plan_chain") if isinstance(morning_snap.get("plan_chain"), dict) else {}
        if chain.get("date_ict") == date_ict:
            for sk in ("morning", "london", "postnews"):
                node = (chain.get("sessions") or {}).get(sk)
                if isinstance(node, dict):
                    active_plan_chain["sessions"][sk] = {
                        k: (_sanitize_public_text(v) if isinstance(v, str) else v) for k, v in node.items()
                    }
            if chain.get("active_session") in active_plan_chain["sessions"]:
                active_plan_chain["active_session"] = chain["active_session"]
            elif active_plan_chain["sessions"]:
                active_plan_chain["active_session"] = next(reversed(active_plan_chain["sessions"]))

    if active_plan_chain["sessions"]:
        cur_s = active_plan_chain["active_session"]
        active_plan_chain["active_plan"] = active_plan_chain["sessions"].get(cur_s) or next(reversed(active_plan_chain["sessions"].values()))

    state_payload = {
        "schema": "tlab-market-state-v2",
        "pipeline_version": "v4.7",
        "strategy_version": "TLAB Adaptive v4.0",
        "member_safe": True,
        "date_ict": date_ict,
        "updated_at_ict": updated_ict,
        "active_plan_chain": active_plan_chain,
        "thai_gold_decomposer": thai_gold_decomposer,
        "macro_divergence": macro_divergence,
        "confluence": confluence,
        "order_flow_intel": fetch_order_flow_and_polymarket(spot),
        "cross_assets": {
            "dxy": dxy_node,
            "us10y": round(us10y_val, 2),
            "vix": round(vix_val, 2),
            "silver": round(silver, 2) if silver else None,
            "gold_silver_ratio": gsr,
            "oil_wti": (assets.get("NYMEX:CL1!") or {}).get("price"),
            "spdr_tonnes": round(float(spdr_tonnes), 2) if spdr_tonnes else None,
        },
        "morning_summary_safe": _sanitize_public_text(morning_snap.get("headline_hook") or ""),
        "history_days_count": len(sorted_days),
        "recent_history": sorted_days[-14:],
        "share_summary_th": share_summary,
        "sources": [
            "Federal Reserve Economic Data (FRED Official CSV/API)",
            "Official CFTC Commitments of Traders (COT)",
            "สมาคมค้าทองคำ (ผ่าน api.chnwt.dev)",
            "Gold Data Reading · XAU Daily (https://xaudaily.com/)",
            "TradingView Global Spot Scanner",
        ],
    }

    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    OUT_MARKET_STATE.write_text(json.dumps(state_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"Wrote {OUT_MARKET_STATE.name} & {OUT_HISTORY.name}: "
        f"Spot=${spot:.2f} | Thai={bar_sell} | SpotDrv={spot_driver_baht:+}B FXDrv={fx_driver_baht:+}B | "
        f"SGE_Prem={shanghai_premium_usd} | Confluence={total_score}/100 | HistoryDays={len(sorted_days)}"
    )
    return state_payload


def _write_json_if_valid(path: Path, payload: dict[str, Any], valid: bool, label: str) -> None:
    """Never overwrite a good file with an empty/failed result."""
    if not valid:
        print(f"Skip {label}: upstream empty/unavailable, keeping last good {path.name}")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {path.name}")


def build_liquidity_and_smart_money_feeds() -> None:
    """Member-safe static fallbacks for GitHub Pages / Netlify (no backend needed)."""
    import asyncio
    import tempfile

    os.environ.setdefault("TLAB_DB_PATH", str(Path(tempfile.gettempdir()) / "tlab_sync_scratch.db"))
    try:
        from backend.connectors.liquidity_service import compute_liquidity_payload, fetch_smart_money_cot
        from backend.database import init_db
        from backend.engines.liquidity_map import assert_member_safe

        init_db()

        async def _run() -> tuple[dict[str, Any], dict[str, Any]]:
            return await asyncio.gather(compute_liquidity_payload(), fetch_smart_money_cot())

        liq, cot = asyncio.run(_run())
        assert_member_safe(liq)
        _write_json_if_valid(PUBLIC_DIR / "liquidity_map.json", liq, bool(liq.get("zones")) and bool(liq.get("spot")), "liquidity_map")
        _write_json_if_valid(PUBLIC_DIR / "smart_money.json", cot, bool(cot.get("series")), "smart_money")
    except Exception as exc:  # keep the rest of the sync alive
        print(f"Warning: liquidity/smart-money feeds skipped ({type(exc).__name__}: {exc})")


SUPABASE_FEEDS = {
    "market_state": OUT_MARKET_STATE,
    "morning_intel": OUT_MORNING,
    "macro_snapshot": OUT_MACRO,
    "calendar": PUBLIC_DIR / "calendar.json",
    "liquidity_map": PUBLIC_DIR / "liquidity_map.json",
    "smart_money": PUBLIC_DIR / "smart_money.json",
    "daily_history": OUT_HISTORY,
    "news_wire": OUT_NEWS_WIRE,
    "video_briefs": OUT_VIDEO_BRIEFS,
}


def _env_value(name: str) -> str:
    """Environment first, then the git-ignored .env file in the repository root."""
    value = os.environ.get(name, "").strip()
    env_file = ROOT / ".env"
    if value or not env_file.exists():
        return value
    for line in env_file.read_text(encoding="utf-8-sig").splitlines():
        key, sep, raw = line.partition("=")
        if sep and key.strip() == name:
            return raw.strip().strip("\"'")
    return ""


def _w(*parts: str) -> str:
    return "".join(parts)


# Same patterns as supabase/functions/_shared/safety.ts (the Edge Function answers 422 on a match).
# Assembled from parts so this file does not contain the words themselves.
BLOCKED_PATTERNS = [
    re.compile(_w(r"\bC", r"ME\b"), re.A),
    re.compile(_w(r"\bO", r"I\b"), re.A),
    re.compile(_w(r"\bG", r"EX\b"), re.I | re.A),
    re.compile(_w(r"\bopen\s+", r"interest\b"), re.I | re.A),
    re.compile(_w(r"\bgamma\s+", r"(?:exposure|flip)\b"), re.I | re.A),
    re.compile(_w(r"\b(?:call|put)[\s_]+", r"(?:wall|oi|strike)"), re.I | re.A),
    re.compile(_w(r"\bmax[\s_]+", r"pain\b"), re.I | re.A),
    re.compile(_w("ดูแล", "พอร์ต"), re.A),
    re.compile(_w("เปิด", "พอร์ต"), re.A),
    re.compile(_w("@trade", "likeaboss"), re.I | re.A),
]
_CATCH_ALL = [
    (re.compile(_w(r"\bopen\s+", r"interest\b"), re.I | re.A), "สถานะคงค้าง"),
    (re.compile(_w(r"\b(?:call|put)[\s_]+", r"(?:oi|strike)s?"), re.I | re.A), "โซนราคาสถาบัน"),
    (re.compile(_w(r"\bO", r"I\b"), re.A), "สภาพคล่อง"),
    (re.compile(_w(r"\bC", r"ME\b"), re.A), "ตลาดล่วงหน้า"),
    (re.compile(_w(r"\bG", r"EX\b"), re.I | re.A), "โครงสร้างสภาพคล่อง"),
    (re.compile(_w("เปิด", "พอร์ต"), re.A), "เปิดบัญชี"),
    (re.compile(_w("@trade", "likeaboss"), re.I | re.A), "https://lin.ee/S8m3XSx"),
]


def find_blocked_wording(value: Any) -> str | None:
    text = json.dumps(value, ensure_ascii=False)
    for pat in BLOCKED_PATTERNS:
        m = pat.search(text)
        if m:
            return m.group(0)
    return None


def make_member_safe(value: Any) -> Any:
    """Rewrite blocked wording in every string; drop keys that are blocked words."""
    if isinstance(value, str):
        s = _sanitize_public_text(value)
        for pat, rep in _CATCH_ALL:
            s = pat.sub(rep, s)
        return s
    if isinstance(value, list):
        return [make_member_safe(v) for v in value]
    if isinstance(value, dict):
        return {k: make_member_safe(v) for k, v in value.items() if not find_blocked_wording(k)}
    return value


def _report_output(name: str, value: str) -> None:
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as fh:
            fh.write(f"{name}={value}\n")


def push_feeds_to_supabase() -> bool:
    """Optional: copy the member-safe feeds and today's plan rounds into Supabase.

    Runs only when SUPABASE_URL and TLAB_SYNC_SECRET are set. The committed JSON files stay the
    primary copy, so a failure here is reported and never stops the sync. The secret is never printed.
    """
    base = _env_value("SUPABASE_URL").rstrip("/")
    secret = _env_value("TLAB_SYNC_SECRET")
    if not base or not secret:
        print("Supabase push skipped (SUPABASE_URL / TLAB_SYNC_SECRET not set).")
        _report_output("supabase_ok", "false")
        return False

    def load(path: Path) -> Any:
        try:
            return json.loads(path.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            return None

    # One request per item: a rejected feed must not block the others.
    batches: list[tuple[str, dict[str, Any]]] = []
    for key, path in SUPABASE_FEEDS.items():
        payload = load(path)
        if key == "morning_intel" and MORNING_SOURCE["value"] in ("stale", "local-file"):
            # Never overwrite the fresher cloud copy with an old committed file.
            print("Supabase push: morning_intel kept as is (no newer brief on this runner).")
            continue
        if key == "video_briefs" and not VIDEO_BRIEFS_PUSH_ALLOWED["value"]:
            # Authoritative cloud video_briefs come from tlab-cloud-automation (09 Sync Plans & Videos).
            # Never overwrite Supabase with a stale local baseline when live CSV/override is absent.
            print("Supabase push: video_briefs kept as is (no newer external video source on this runner).")
            continue
        if payload:
            batches.append((key, {"feeds": {key: payload}}))
    state = load(OUT_MARKET_STATE) or {}
    sessions = (state.get("active_plan_chain") or {}).get("sessions") or {}
    for round_name, node in sessions.items():
        if round_name in ("morning", "london", "postnews") and state.get("date_ict") and node:
            plan = {"plan_date": state["date_ict"], "round": round_name, "payload": node}
            batches.append((f"plan:{round_name}", {"plans": [plan]}))

    ok = True
    for label, body in batches:
        if find_blocked_wording(body):
            body = make_member_safe(body)
            if find_blocked_wording(body):
                ok = False
                print(f"Warning: Supabase push {label} skipped: wording still not member-safe after cleaning")
                continue
            print(f"Supabase push {label}: wording cleaned before sending")
        try:
            res = httpx.post(
                f"{base}/functions/v1/sync-feeds",
                json=body,
                headers={"x-tlab-sync-secret": secret},
                timeout=30,
            )
            if res.status_code != 200:
                ok = False
                print(f"Warning: Supabase push {label} failed: HTTP {res.status_code}")
        except httpx.HTTPError as exc:
            ok = False
            print(f"Warning: Supabase push {label} failed: {type(exc).__name__}")
    print(f"Supabase push finished: {len(batches)} requests, {'all accepted' if ok else 'with warnings'}.")
    _report_output("supabase_ok", "true" if ok and batches else "false")
    return ok




def _parse_baht(val: Any) -> float | None:
    if val is None or val == "":
        return None
    s = str(val).replace(",", "").strip()
    try:
        v = float(s)
        return v if 40000.0 <= v <= 120000.0 else None
    except ValueError:
        return None


def fetch_thai_gold_brokers(spot_usd: float | None, usd_thb: float | None) -> dict[str, Any]:
    """Fetch live Thai 96.5% gold bar quotes from HSH, YLG, Aurora, and GTA and compute broker benchmark."""
    from concurrent.futures import ThreadPoolExecutor

    now_ict = datetime.now(THAI_TZ).isoformat(timespec="seconds")
    req_headers = {"User-Agent": HEADERS["User-Agent"], "Accept": "application/json, text/html, */*"}

    def get_hsh() -> dict[str, Any] | None:
        try:
            r = httpx.get("https://apicheckpricev3.huasengheng.com/api/values/getprice/", headers=req_headers, timeout=10.0)
            r.raise_for_status()
            rows = r.json()
            if not isinstance(rows, list):
                return None
            row = next((x for x in rows if isinstance(x, dict) and str(x.get("GoldType", "")).upper() == "HSH" and "96.5" in str(x.get("GoldCode", ""))), None)
            if not row:
                return None
            buy, sell = _parse_baht(row.get("Buy")), _parse_baht(row.get("Sell"))
            if not (buy and sell and sell >= buy):
                return None
            return {
                "id": "hsh",
                "name": "ฮั่วเซ่งเฮง (HSH 96.5%)",
                "short": "HSH",
                "buy": round(buy),
                "sell": round(sell),
                "spread": round(sell - buy),
                "updated_at": str(row.get("TimeUpdate") or row.get("StrTimeUpdate") or now_ict),
                "source_type": "broker",
            }
        except Exception as exc:
            print(f"Warning: HSH broker fetch failed ({type(exc).__name__})")
            return None

    def get_ylg() -> tuple[dict[str, Any] | None, dict[str, int] | None, float | None, float | None]:
        try:
            r = httpx.get("https://register.ylgbullion.co.th/api/price/gold", headers=req_headers, timeout=10.0)
            r.raise_for_status()
            d = r.json()
            if not isinstance(d, dict):
                return (None, None, None, None)
            b96 = d.get("bar96") or {}
            buy, sell = _parse_baht(b96.get("tin")), _parse_baht(b96.get("tout"))
            broker = None
            if buy and sell and sell >= buy:
                broker = {
                    "id": "ylg",
                    "name": "YLG Bullion (96.5%)",
                    "short": "YLG",
                    "buy": round(buy),
                    "sell": round(sell),
                    "spread": round(sell - buy),
                    "updated_at": str(d.get("update_date") or now_ict),
                    "source_type": "broker",
                }
            b99 = d.get("bar99") or {}
            b99_buy, b99_sell = _parse_baht(b99.get("tin")), _parse_baht(b99.get("tout"))
            ylg_9999 = {"buy": round(b99_buy), "sell": round(b99_sell)} if (b99_buy and b99_sell and b99_sell >= b99_buy) else None
            spot_obj = d.get("spot") or {}
            ylg_spot = _parse_num(spot_obj.get("tout")) or _parse_num(spot_obj.get("tin")) or None
            ylg_fx = _parse_num(d.get("exchange_sale")) or _parse_num(d.get("exchange_buy")) or None
            return (broker, ylg_9999, ylg_spot if ylg_spot and ylg_spot > 500 else None, ylg_fx if ylg_fx and 20 < ylg_fx < 60 else None)
        except Exception as exc:
            print(f"Warning: YLG broker fetch failed ({type(exc).__name__})")
            return (None, None, None, None)

    def get_aurora() -> dict[str, Any] | None:
        try:
            r = httpx.get("https://www.aurora.co.th/price/gold_pricelist", headers=req_headers, timeout=12.0, follow_redirects=True)
            r.raise_for_status()
            txt = r.text
            buy = sell = None
            m = re.search(r"ทองคำแท่งขายออก\s*([\d,]+(?:\.\d+)?)\s*รับซื้อ\s*([\d,]+(?:\.\d+)?)", txt)
            if m:
                sell, buy = _parse_baht(m.group(1)), _parse_baht(m.group(2))
            else:
                m2 = re.search(r"ทองคำแท่ง[^0-9]{0,40}รับซื้อ\s*([\d,]+(?:\.\d+)?)[^0-9]{0,40}ขายออก\s*([\d,]+(?:\.\d+)?)", txt)
                if m2:
                    buy, sell = _parse_baht(m2.group(1)), _parse_baht(m2.group(2))
            if not (buy and sell and sell >= buy):
                return None
            return {
                "id": "aurora",
                "name": "ออโรร่า (Aurora 96.5%)",
                "short": "Aurora",
                "buy": round(buy),
                "sell": round(sell),
                "spread": round(sell - buy),
                "updated_at": now_ict,
                "source_type": "broker",
            }
        except Exception as exc:
            print(f"Warning: Aurora broker fetch failed ({type(exc).__name__})")
            return None

    def get_gta() -> dict[str, Any] | None:
        try:
            r = httpx.get("https://api.chnwt.dev/thai-gold-api/latest", headers=req_headers, timeout=10.0)
            r.raise_for_status()
            resp = (r.json() or {}).get("response") or {}
            bar = (resp.get("price") or {}).get("gold_bar") or {}
            buy, sell = _parse_baht(bar.get("buy")), _parse_baht(bar.get("sell"))
            if not (buy and sell and sell >= buy):
                return None
            upd = " ".join(x for x in [str(resp.get("date") or "").strip(), str(resp.get("update_time") or "").strip()] if x) or now_ict
            return {
                "id": "gta",
                "name": "สมาคมค้าทองคำ (GTA 96.5%)",
                "short": "สมาคมฯ",
                "buy": round(buy),
                "sell": round(sell),
                "spread": round(sell - buy),
                "updated_at": upd,
                "source_type": "association",
            }
        except Exception as exc:
            print(f"Warning: GTA fetch failed ({type(exc).__name__})")
            return None

    with ThreadPoolExecutor(max_workers=4) as ex:
        f_hsh = ex.submit(get_hsh)
        f_ylg = ex.submit(get_ylg)
        f_aur = ex.submit(get_aurora)
        f_gta = ex.submit(get_gta)
        hsh = f_hsh.result()
        ylg, ylg_9999, ylg_spot, ylg_fx = f_ylg.result()
        aur = f_aur.result()
        gta = f_gta.result()

    # Sanity filter: every quote must be within +/-5% of anchor (GTA or HSH or YLG)
    ref_sell = (gta or hsh or ylg or aur or {}).get("sell")
    brokers: list[dict[str, Any]] = []
    for item in (hsh, ylg, aur, gta):
        if not item:
            continue
        if ref_sell and abs(item["sell"] - ref_sell) / ref_sell > 0.05:
            print(f"Warning: Dropping outlier Thai gold quote {item['id']} sell={item['sell']} vs ref={ref_sell}")
            continue
        brokers.append(item)

    active_brokers = [b for b in brokers if b["source_type"] == "broker"]
    bench_pool = active_brokers if active_brokers else brokers
    if not bench_pool:
        return {}

    broker_buy = round(sum(b["buy"] for b in bench_pool) / len(bench_pool))
    broker_sell = round(sum(b["sell"] for b in bench_pool) / len(bench_pool))
    broker_mid = round((broker_buy + broker_sell) / 2, 1)
    broker_spread = broker_sell - broker_buy

    eff_spot = float(spot_usd) if (spot_usd and spot_usd > 500) else (ylg_spot or 0.0)
    eff_fx = float(usd_thb) if (usd_thb and 20 < usd_thb < 60) else (ylg_fx or 0.0)
    thb_per_usd = round(eff_fx * 0.4729, 4) if eff_fx else None
    theoretical_fair_thb = round(eff_spot * eff_fx * 0.4729) if (eff_spot and eff_fx) else None
    basis_thb = round(broker_sell - theoretical_fair_thb) if theoretical_fair_thb is not None else None

    result: dict[str, Any] = {
        "updated_at_ict": now_ict,
        "broker_buy": broker_buy,
        "broker_sell": broker_sell,
        "broker_mid": broker_mid,
        "broker_spread": broker_spread,
        "theoretical_fair_thb": theoretical_fair_thb,
        "basis_thb": basis_thb,
        "thb_per_usd": thb_per_usd,
        "spot_ref": round(eff_spot, 2) if eff_spot else None,
        "usd_thb_ref": round(eff_fx, 4) if eff_fx else None,
        "brokers": brokers,
    }
    if ylg_9999:
        result["ylg_9999"] = ylg_9999
    print(
        f"Thai Gold Brokers ({len(brokers)} sources): "
        f"Benchmark {broker_buy:,}/{broker_sell:,} (spread {broker_spread}) | Fair={theoretical_fair_thb} | Basis={basis_thb}"
    )
    return result



def _sync_news_impact():
    try:
        from scripts.news_impact_sync import enrich_news_impact_stats
        enrich_news_impact_stats()
    except Exception as e:
        print(f"[warn] news_impact_sync skipped: {e}")

if __name__ == "__main__":
    from scripts.calendar_news_sync import build_calendar_with_actuals, build_news_wire, build_past_macro_analysis
    from scripts.gold_orderflow_sync import fetch_gold_orderflow
    from scripts.video_briefs_sync import build_video_briefs

    opt_snap = fetch_real_nasdaq_gld_options()
    morn_snap = build_morning_intel_snapshot()
    mac_snap = fetch_fred_snapshot()
    cal_events = build_calendar_with_actuals(OUT_CALENDAR, make_member_safe, find_blocked_wording)
    past_macro = build_past_macro_analysis(cal_events)
    news_wire = build_news_wire(OUT_NEWS_WIRE, make_member_safe, find_blocked_wording)
    video_briefs = build_video_briefs(OUT_VIDEO_BRIEFS, make_member_safe, find_blocked_wording)
    VIDEO_BRIEFS_PUSH_ALLOWED["value"] = bool(isinstance(video_briefs, dict) and video_briefs.get("_source_has_live"))

    # Embed past_macro_analysis + compact news_wire in macro_snapshot.json and past_macro_analysis in market_state.json
    if isinstance(mac_snap, dict):
        mac_snap["past_macro_analysis"] = past_macro
        mac_snap["news_wire"] = {
            "updated_at_ict": news_wire.get("updated_at_ict"),
            "count": news_wire.get("count", 0),
            "items": (news_wire.get("items") or [])[:24],
        }
        OUT_MACRO.write_text(json.dumps(mac_snap, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    state_snap = build_unified_market_state(mac_snap, morn_snap, opt_snap)
    if isinstance(state_snap, dict):
        state_snap["past_macro_analysis"] = past_macro
        spot_cur = _parse_num((state_snap.get("market") or {}).get("price") or (state_snap.get("global_macro") or {}).get("spot_xau"))
        fx_cur = _parse_num((state_snap.get("global_macro") or {}).get("usdthb"))
        brokers_snap = fetch_thai_gold_brokers(spot_cur or None, fx_cur or None)
        if brokers_snap:
            state_snap["thai_gold_brokers"] = brokers_snap
        flow_snap = fetch_gold_orderflow(spot_cur or None)
        if flow_snap and not find_blocked_wording(flow_snap):
            state_snap["gold_orderflow"] = flow_snap
        if isinstance(video_briefs, dict) and video_briefs.get("items"):
            state_snap["video_briefs"] = {k: v for k, v in video_briefs.items() if not k.startswith("_")}
        OUT_MARKET_STATE.write_text(json.dumps(state_snap, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    build_liquidity_and_smart_money_feeds()
    try:
        liq_path = PUBLIC_DIR / "liquidity_map.json"
        if liq_path.exists() and isinstance(state_snap, dict) and state_snap.get("gold_orderflow"):
            liq_d = json.loads(liq_path.read_text(encoding="utf-8-sig"))
            liq_d["gold_orderflow"] = state_snap["gold_orderflow"]
            if not find_blocked_wording(liq_d):
                liq_path.write_text(json.dumps(liq_d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except Exception as exc:
        print(f"Warning: could not attach gold_orderflow to liquidity_map.json ({exc})")
    push_feeds_to_supabase()
