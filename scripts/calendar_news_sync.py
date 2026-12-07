#!/usr/bin/env python3
"""Live Economic Calendar (with TradingView past actuals + next-week events),
Past Macro Analysis synthesis, and Thai-translated Live Market News Wire.

Zero synthetic numbers. Every public string is scrubbed through the caller's compliance filter.
"""
from __future__ import annotations

import hashlib
import html
import json
import os
import re
import urllib.parse
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any, Callable

import httpx

THAI_TZ = timezone(timedelta(hours=7))

TV_CALENDAR_URL = "https://economic-calendar.tradingview.com/events"
FF_FALLBACK_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"

TV_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Origin": "https://www.tradingview.com",
    "Referer": "https://www.tradingview.com/",
    "Accept": "application/json, text/plain, */*",
}

RSS_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "application/rss+xml, application/xml, text/xml, */*",
}

COUNTRY_TO_CUR = {
    "US": "USD",
    "EU": "EUR",
    "GB": "GBP",
    "JP": "JPY",
    "CN": "CNY",
    "AU": "AUD",
    "CA": "CAD",
    "CH": "CHF",
}

US_GOLD_HIGH_EXCLUDE_RE = re.compile(
    r"nonfarm\s+productivity|government\s+payrolls|manufacturing\s+payrolls|unit\s+labor\s+costs",
    re.IGNORECASE,
)

US_GOLD_HIGH_RE = re.compile(
    r"non[-\s]?farm\s+payrolls|non[-\s]?farm\s+employment|\bcpi\b|core\s+cpi|\bpce\b|core\s+pce|\bfomc\b|"
    r"fed\s+interest\s+rate|federal\s+funds\s+rate|ism\s+manufacturing\s+pmi|ism\s+services\s+pmi|"
    r"\bjolts?\s+job\s+openings|\bgdp\b|retail\s+sales|initial\s+jobless\s+claims|unemployment\s+(?:rate|claims)|"
    r"\badp\b|\bppi\b|powell|warsh|average\s+hourly\s+earnings|michigan\s+consumer\s+sentiment",
    re.IGNORECASE,
)

TIER1_USD_PRIORITY_RE = re.compile(
    r"fed\s+interest\s+rate|fomc|non[-\s]?farm\s+payrolls|\bcpi\b|core\s+pce|unemployment\s+rate|"
    r"ism\s+services\s+pmi|ism\s+manufacturing\s+pmi|jolts?\s+job\s+openings|retail\s+sales|\bgdp\b|adp|ppi|initial\s+jobless\s+claims",
    re.IGNORECASE,
)

INVERSE_USD_RE = re.compile(
    r"unemployment\s+rate|initial\s+jobless|jobless\s+claims|unemployment\s+claims|continuing\s+jobless",
    re.IGNORECASE,
)

BULLISH_USD_RE = re.compile(
    r"non[-\s]?farm|payroll|\bism\b|\bjolts?\b|\badp\b|\bcpi\b|\bppi\b|\bpce\b|\bgdp\b|"
    r"retail\s+sales|hourly\s+earnings|consumer\s+sentiment|interest\s+rate|funds\s+rate|"
    r"\bpmi\b|durable\s+goods|personal\s+(?:income|spending)|housing\s+starts|building\s+permits|"
    r"industrial\s+production|empire\s+state|philly\s+fed|consumer\s+confidence",
    re.IGNORECASE,
)


def _fmt_tv_val(val: Any, unit: Any, scale: Any) -> str:
    if val is None or val == "":
        return ""
    try:
        num = float(val)
    except (TypeError, ValueError):
        return str(val).strip()
    if abs(num - round(num)) < 1e-9:
        num_str = str(int(round(num)))
    else:
        num_str = f"{num:.3f}".rstrip("0").rstrip(".")
    u = str(unit or "").strip()
    sc = str(scale or "").strip().upper()
    if sc in ("K", "M", "B", "T"):
        return f"{num_str}{sc}"
    if u == "%":
        return f"{num_str}%"
    if u:
        return f"{num_str}{u}"
    return num_str


def _parse_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    if isinstance(val, (int, float)):
        return float(val)
    m = re.search(r"-?\d+(?:\.\d+)?", str(val).replace(",", ""))
    if not m:
        return None
    n = float(m.group(0))
    s = str(val).upper()
    if re.search(r"K\b", s):
        n *= 1e3
    elif re.search(r"M\b", s):
        n *= 1e6
    elif re.search(r"B\b", s):
        n *= 1e9
    return n


def _eval_gold_impact(title: str, currency: str, actual_raw: Any, forecast_raw: Any, actual_str: str, forecast_str: str) -> tuple[str, str]:
    """Return (gold_bias, gold_note_th) for released events with actual & forecast."""
    if not actual_str or not forecast_str:
        return ("", "")
    a = _parse_float(actual_raw)
    f = _parse_float(forecast_raw)
    if a is None or f is None:
        return ("", "")

    if abs(a - f) < 1e-9:
        return ("neutral", f"จริง {actual_str} ตามคาด {forecast_str} → ผลต่อทองเป็นกลาง")

    if currency != "USD":
        rel = "สูงกว่าคาด" if a > f else "ต่ำกว่าคาด"
        return ("neutral", f"จริง {actual_str} {rel} {forecast_str} ({currency} กระทบทองทางอ้อมผ่าน DXY)")

    if INVERSE_USD_RE.search(title):
        if a > f:
            return ("bullish", f"จริง {actual_str} สูงกว่าคาด {forecast_str} → ตลาดแรงงานชะลอ ดอลลาร์อ่อน หนุนทองคำ")
        return ("bearish", f"จริง {actual_str} ต่ำกว่าคาด {forecast_str} → ตลาดแรงงานแกร่ง ดอลลาร์แข็ง กดดันทองคำ")

    if BULLISH_USD_RE.search(title):
        if a > f:
            return ("bearish", f"จริง {actual_str} สูงกว่าคาด {forecast_str} → ดอลลาร์แข็ง กดดันทองคำ")
        return ("bullish", f"จริง {actual_str} ต่ำกว่าคาด {forecast_str} → ดอลลาร์อ่อน หนุนทองคำ")

    rel = "สูงกว่าคาด" if a > f else "ต่ำกว่าคาด"
    return ("neutral", f"จริง {actual_str} {rel} {forecast_str} → รอดูปฏิกิริยาบอนด์และดอลลาร์")


def _to_ict_iso(date_str: str) -> str | None:
    if not date_str:
        return None
    try:
        dt = datetime.fromisoformat(date_str.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(THAI_TZ).isoformat(timespec="seconds")
    except ValueError:
        return None


def build_calendar_with_actuals(
    out_path: Path,
    scrub_fn: Callable[[Any], Any],
    find_blocked_fn: Callable[[Any], str | None],
) -> list[dict[str, Any]]:
    """Fetch ±7d events from TradingView (real actuals + upcoming next week), fallback to FF."""
    now_utc = datetime.now(timezone.utc)
    frm = (now_utc - timedelta(days=7)).strftime("%Y-%m-%dT00:00:00.000Z")
    to = (now_utc + timedelta(days=7)).strftime("%Y-%m-%dT23:59:59.000Z")

    events: list[dict[str, Any]] = []
    source = "tradingview"
    try:
        r = httpx.get(
            TV_CALENDAR_URL,
            params={"from": frm, "to": to, "countries": "US,EU,GB,JP,CN,AU,CA,CH"},
            headers=TV_HEADERS,
            timeout=20.0,
        )
        r.raise_for_status()
        raw_items = (r.json() or {}).get("result") or []
        seen: set[tuple[str, str, str]] = set()
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            title = str(item.get("title") or "").strip()
            country_code = str(item.get("country") or "").upper().strip()
            cur = COUNTRY_TO_CUR.get(country_code) or str(item.get("currency") or "").upper().strip()
            ict_date = _to_ict_iso(str(item.get("date") or ""))
            if not title or not cur or not ict_date:
                continue
            dedup_key = (ict_date[:16], cur, title.lower())
            if dedup_key in seen:
                continue
            seen.add(dedup_key)

            imp_raw = item.get("importance")
            if imp_raw == 1:
                impact = "High"
            elif imp_raw == 0:
                impact = "Medium"
            else:
                impact = "Low"
            if cur == "USD" and US_GOLD_HIGH_RE.search(title) and not US_GOLD_HIGH_EXCLUDE_RE.search(title):
                impact = "High"

            unit = item.get("unit")
            scale = item.get("scale")
            actual_str = _fmt_tv_val(item.get("actual"), unit, scale)
            forecast_str = _fmt_tv_val(item.get("forecast"), unit, scale)
            previous_str = _fmt_tv_val(item.get("previous"), unit, scale)
            gold_bias, gold_note = _eval_gold_impact(
                title, cur, item.get("actual"), item.get("forecast"), actual_str, forecast_str
            )

            ev: dict[str, Any] = {
                "title": title,
                "country": cur,
                "date": ict_date,
                "impact": impact,
                "forecast": forecast_str,
                "previous": previous_str,
                "actual": actual_str,
                "source": "TradingView",
            }
            if gold_bias:
                ev["gold_bias"] = gold_bias
            if gold_note:
                ev["gold_note_th"] = gold_note
            events.append(ev)
        events.sort(key=lambda e: (e["date"], 0 if e["country"] == "USD" else 1, e["title"]))
    except Exception as exc:
        print(f"Warning: TradingView calendar fetch failed ({type(exc).__name__}: {exc}); trying FF fallback.")
        source = "ff_fallback"

    if not events:
        try:
            r = httpx.get(FF_FALLBACK_URL, headers=RSS_HEADERS, timeout=20.0)
            r.raise_for_status()
            ff = r.json()
            if isinstance(ff, list):
                for item in ff:
                    if not isinstance(item, dict):
                        continue
                    ict_date = _to_ict_iso(str(item.get("date") or "")) or str(item.get("date") or "")
                    events.append(
                        {
                            "title": str(item.get("title") or "").strip(),
                            "country": str(item.get("country") or "").upper().strip(),
                            "date": ict_date,
                            "impact": str(item.get("impact") or "Low"),
                            "forecast": str(item.get("forecast") or "").strip(),
                            "previous": str(item.get("previous") or "").strip(),
                            "actual": str(item.get("actual") or "").strip(),
                            "source": "ForexFactory",
                        }
                    )
        except Exception as exc:
            print(f"Warning: FF calendar fallback also failed ({type(exc).__name__}: {exc}).")

    if events:
        cleaned = scrub_fn(events)
        if not find_blocked_fn(cleaned):
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_text(json.dumps(cleaned, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            with_actual = sum(1 for e in cleaned if e.get("actual"))
            print(f"Wrote {out_path.name} ({source}): {len(cleaned)} events ({with_actual} with actuals)")
            return cleaned
        print("Warning: calendar contained blocked wording after scrub; keeping previous calendar.json")

    if out_path.exists():
        try:
            prev = json.loads(out_path.read_text(encoding="utf-8-sig"))
            if isinstance(prev, list):
                return prev
        except Exception:
            pass
    return []


def build_past_macro_analysis(calendar_events: list[dict[str, Any]]) -> dict[str, Any]:
    """Synthesize released High-Impact USD events from the past 7 days + next major USD event."""
    now_ict = datetime.now(THAI_TZ)
    cutoff_past = now_ict - timedelta(days=7)
    cutoff_future = now_ict + timedelta(days=7)

    released_usd: list[tuple[datetime, int, dict[str, Any]]] = []
    upcoming_usd: list[tuple[int, datetime, dict[str, Any]]] = []
    seen_released: set[tuple[str, str]] = set()

    for ev in calendar_events:
        if str(ev.get("country") or "").upper() != "USD":
            continue
        if str(ev.get("impact") or "") != "High":
            continue
        d_str = str(ev.get("date") or "")
        try:
            dt = datetime.fromisoformat(d_str.replace("Z", "+00:00")).astimezone(THAI_TZ)
        except ValueError:
            continue

        title = str(ev.get("title") or "")
        actual = str(ev.get("actual") or "").strip()
        is_tier1 = 0 if TIER1_USD_PRIORITY_RE.search(title) else 1
        if cutoff_past <= dt <= now_ict and actual:
            dk = (title.lower(), dt.strftime("%Y-%m-%d"))
            if dk in seen_released:
                continue
            seen_released.add(dk)
            released_usd.append((dt, is_tier1, ev))
        elif now_ict < dt <= cutoff_future:
            upcoming_usd.append((is_tier1, dt, ev))

    # Tier-1 headlines first, then newest first
    released_usd.sort(key=lambda x: (x[1], -x[0].timestamp()))
    upcoming_usd.sort(key=lambda x: (x[0], x[1]))

    bullish = 0
    bearish = 0
    neutral = 0
    items: list[dict[str, Any]] = []
    for dt, _, ev in released_usd[:10]:
        bias = str(ev.get("gold_bias") or "neutral")
        if bias == "bullish":
            bullish += 1
        elif bias == "bearish":
            bearish += 1
        else:
            neutral += 1
        items.append(
            {
                "title": ev.get("title") or "",
                "date": ev.get("date") or "",
                "thai_date": dt.strftime("%d/%m"),
                "thai_time": dt.strftime("%H:%M"),
                "actual": ev.get("actual") or "",
                "forecast": ev.get("forecast") or "",
                "previous": ev.get("previous") or "",
                "gold_bias": bias,
                "gold_note_th": ev.get("gold_note_th") or f"จริง {ev.get('actual')} (คาด {ev.get('forecast') or '—'})",
            }
        )

    if bullish > bearish:
        net_bias = "bullish"
        net_label = "เอียงหนุนทองคำ"
    elif bearish > bullish:
        net_bias = "bearish"
        net_label = "เอียงกดดันทองคำ"
    else:
        net_bias = "mixed"
        net_label = "คละกันสองฝั่ง (ตลาดรอดูตัวเลขถัดไป)"

    if items:
        top_bits = [f"{it['title']} จริง {it['actual']}" + (f" (คาด {it['forecast']})" if it["forecast"] else "") for it in items[:3]]
        summary_th = (
            f"รอบ 7 วันที่ผ่านมา ตัวเลขสหรัฐฯ ระดับสูงออกแล้ว {len(items)} รายการ "
            f"(หนุนทอง {bullish} · กดดันทอง {bearish} · เป็นกลาง {neutral}) ภาพรวมมหภาค{net_label} — "
            f"ไฮไลต์ล่าสุด: {' · '.join(top_bits)}"
        )
    else:
        summary_th = "ยังไม่มีตัวเลขสหรัฐฯ ระดับสูงที่มีค่าจริงในช่วง 7 วันที่ผ่านมา"

    next_major = None
    if upcoming_usd:
        _, ndt, nev = upcoming_usd[0]
        next_major = {
            "title": nev.get("title") or "",
            "date": nev.get("date") or "",
            "thai_date": ndt.strftime("%d/%m"),
            "thai_time": ndt.strftime("%H:%M"),
            "forecast": nev.get("forecast") or "",
            "previous": nev.get("previous") or "",
            "country": "USD",
        }

    return {
        "updated_at_ict": now_ict.isoformat(timespec="seconds"),
        "released_count": len(items),
        "bullish_count": bullish,
        "bearish_count": bearish,
        "neutral_count": neutral,
        "net_gold_bias": net_bias,
        "summary_th": summary_th,
        "next_major_event": next_major,
        "items": items,
    }


# ---------------------------------------------------------------------------
# Live Thai-Summarized Market News Wire
# (FXStreet + ForexLive + CNBC Economy + ประชาชาติธุรกิจ + InfoQuest)
# ---------------------------------------------------------------------------
CONTENT_NS = "{http://purl.org/rss/1.0/modules/content/}encoded"

# (url, source_name, kind, lang, rss_limit, fetch_article_html)
RSS_SOURCES = [
    ("https://www.fxstreet.com/rss/news", "FXStreet", "news", "en", 20, True),
    ("https://www.fxstreet.com/rss/analysis", "FXStreet", "insight", "en", 16, True),
    ("https://www.forexlive.com/feed/news", "ForexLive", "news", "en", 24, False),
    ("https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258", "CNBC Economy", "news", "en", 18, True),
    ("https://www.prachachat.net/finance/feed", "ประชาชาติธุรกิจ", "news", "th", 22, False),
    ("https://www.infoquest.co.th/feed", "InfoQuest", "news", "th", 18, True),
]

THAI_GOLD_FALLBACK_FEED = (
    "https://news.google.com/rss/search?q=%E0%B8%A3%E0%B8%B2%E0%B8%84%E0%B8%B2%E0%B8%97%E0%B8%AD%E0%B8%87+OR+XAUUSD&hl=th&gl=TH&ceid=TH:th",
    "ข่าวทองไทย",
    "news",
    "th",
    10,
    False,
)

GOLD_KW = re.compile(r"gold|xau|bullion|precious|ทองคำ|ราคาทอง|ทองแท่ง|สมาคมค้าทอง", re.IGNORECASE)
MACRO_KW = re.compile(
    r"fed|fomc|powell|warsh|cpi|pce|nfp|payroll|inflation|gdp|treasury|yield|bond|jobless|unemployment|ism|oecd|tariff|recession|central bank|rate cut|rate hike|ดอกเบี้ย|เงินเฟ้อ|เฟด|เศรษฐกิจ|ธปท\.|กนง\.|ส่งออก|คลัง|พันธบัตร",
    re.IGNORECASE,
)
FX_KW = re.compile(r"eur/usd|gbp/usd|usd/jpy|aud/usd|usd/cad|dxy|dollar|yen|euro|pound|forex|currency|เงินบาท|ค่าเงินบาท|ดอลลาร์", re.IGNORECASE)
COMM_KW = re.compile(r"silver|oil|wti|brent|crude|copper|commodity|commodities|opec|น้ำมัน|โลหะเงิน|พลังงาน", re.IGNORECASE)
RELEVANT_NEWS_KW = re.compile(
    r"gold|xau|bullion|precious|silver|oil|crude|wti|brent|fed|fomc|powell|warsh|cpi|pce|nfp|payroll|jobs|labor|inflation|gdp|treasury|yield|bond|dxy|dollar|forex|rate|central bank|oecd|tariff|economy|market|ทองคำ|ราคาทอง|ทองแท่ง|เงินบาท|ค่าเงิน|ดอลลาร์|ดอกเบี้ย|เงินเฟ้อ|เฟด|ธปท|กนง|เศรษฐกิจ|น้ำมัน|หุ้น|ตลาดทุน|พันธบัตร",
    re.IGNORECASE,
)

BULL_GOLD_KW = re.compile(
    r"gold.*(rise|rally|jump|surge|gain|climbs|high|rebound|bid|support|bullish)|dollar.*(fall|drop|weak|slip)|rate cut|safe[- ]haven|geopolit|ทอง.*(พุ่ง|ขึ้น|บวก|ดีด|นิวไฮ|ปรับขึ้น|แรงซื้อ)|ดอลลาร์อ่อน|ลดดอกเบี้ย",
    re.IGNORECASE,
)
BEAR_GOLD_KW = re.compile(
    r"gold.*(fall|drop|slip|sink|slide|retreat|pressure|bearish|down|loses)|dollar.*(rally|surge|strong|gain)|hawkish|yields? (rise|jump|surge)|ทอง.*(ร่วง|ลง|ลบ|ย่อ|ปรับลด|ถูกกดดัน)|ดอลลาร์แข็ง|ขึ้นดอกเบี้ย",
    re.IGNORECASE,
)

BOILERPLATE_RE = re.compile(
    r"forward[- ]looking statements|will not accept liability|not investment advice|risk disclosure|"
    r"subscribe to our|sign up for|newsletter|cookie policy|privacy policy|all rights reserved|"
    r"follow us on|join our telegram|click here to|read more:|related articles|most popular|"
    r"fxstreet insights team|is a financial analyst|disclosure:|editor'?s note|"
    r"advertis(?:ement|ing)|sponsored content|download our app|get the latest|"
    r"the post\s+.+appeared first on|appeared first on|"
    r"is one of the most traded currencies|also known as the kiwi|one of the bank of japan'?s mandates|"
    r"macroeconomic data releases in .* are key to assessing|"
    r"อ่านข่าวต้นฉบับ|อ่านข่าวเพิ่มเติม|ติดตามข่าวสาร|กดติดตาม|ขอบคุณภาพ|คลิกอ่านที่นี่|ประชาชาติธุรกิจออนไลน์|ข่าวที่เกี่ยวข้อง",
    re.IGNORECASE,
)

THAI_FINANCE_GLOSSARY: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"การลงทุนห่อข่าวตลาดสดอเมริกา|ห่อข่าวตลาดสดอเมริกา"), "สรุปตลาดอเมริกา"),
    (re.compile(r"เงินเดือนนอกภาคเกษตร"), "การจ้างงานนอกภาคเกษตร (NFP)"),
    (re.compile(r"เฟดเดอรัล\s*รีเสิร์ฟ|ธนาคารกลางสหรัฐอเมริกา|ธนาคารกลางสหรัฐ(?!ฯ)"), "ธนาคารกลางสหรัฐฯ (เฟด)"),
    (re.compile(r"\(เฟด\)\s*\(Fed\)", re.IGNORECASE), "(เฟด)"),
    (re.compile(r"ผลตอบแทนพันธบัตรกระทรวงการคลัง(?:สหรัฐ(?:อเมริกา|ฯ)?)?"), "บอนด์ยีลด์สหรัฐฯ"),
    (re.compile(r"อัตราผลตอบแทนพันธบัตรรัฐบาลสหรัฐ(?:อเมริกา|ฯ)?"), "บอนด์ยีลด์สหรัฐฯ"),
    (re.compile(r"พันธบัตรกระทรวงการคลังสหรัฐ(?:อเมริกา|ฯ)?"), "พันธบัตรสหรัฐฯ"),
    (re.compile(r"การปรับลดอัตรา(?:ดอกเบี้ย)?"), "การลดดอกเบี้ย"),
    (re.compile(r"การปรับขึ้นอัตรา(?:ดอกเบี้ย)?"), "การขึ้นดอกเบี้ย"),
    (re.compile(r"จุดพื้นฐาน"), "bps"),
    (re.compile(r"ข้อมูลงาน|ตัวเลขงาน"), "ตัวเลขการจ้างงาน"),
    (re.compile(r"การพิมพ์(?=\s*(?:เงินเฟ้อ|ตัวเลข|CPI|PCE|NFP|GDP|PMI|ออกมา|สูง|ต่ำ|ล่าสุด))"), "ตัวเลขประกาศ"),
    (re.compile(r"ภาวะกระทิง|ตลาดกระทิง|ฝั่งกระทิง|พวกกระทิง|กระทิง(?=\s*(?:ทอง|ดอลลาร์|ตลาด|เข้าซื้อ|คุม|ผลัก|พยายาม|ยังคง|มอง|ตั้งเป้า|เล็ง))"), "ฝั่งซื้อ (Bull) "),
    (re.compile(r"ภาวะหมี|ตลาดหมี|ฝั่งหมี|พวกหมี|หมี(?=\s*(?:ทอง|ดอลลาร์|ตลาด|เข้าขาย|คุม|กด|พยายาม|ยังคง|มอง|ตั้งเป้า|เล็ง))"), "ฝั่งขาย (Bear) "),
    (re.compile(r"ที่หลบภัยที่ปลอดภัย|สินทรัพย์ที่ปลอดภัยที่หลบภัย|ที่หลบภัยปลอดภัย"), "สินทรัพย์ปลอดภัย"),
    (re.compile(r"ความตึงเครียดทางภูมิรัฐศาสตร์ที่เพิ่มขึ้น"), "ความตึงเครียดทางภูมิรัฐศาสตร์ที่เร่งตัว"),
    # Pre-scrub institutional/forbidden exchange acronyms so articles stay compliant & readable
    (re.compile(r"\bCME\s+FedWatch\b", re.IGNORECASE), "ตลาดคาดการณ์ดอกเบี้ยสหรัฐฯ"),
    (re.compile(r"\bCME\s+Group\b|\bCME\b", re.IGNORECASE), "ตลาดฟิวเจอร์สสหรัฐฯ"),
    (re.compile(r"\bopen\s+interest\b", re.IGNORECASE), "สถานะสัญญาคงค้าง"),
    (re.compile(r"\bOI\b"), "สถานะสัญญาคงค้าง"),
    (re.compile(r"\bGEX\b", re.IGNORECASE), "โครงสร้างสภาพคล่องออปชัน"),
    (re.compile(r"\bmax[\s_]+pain\b", re.IGNORECASE), "ระดับสมดุลออปชัน"),
    (re.compile(r"\bgamma\s+(?:exposure|flip)\b", re.IGNORECASE), "จุดเปลี่ยนความผันผวน"),
    (re.compile(r"\b(?:call|put)[\s_]+(?:wall|oi|strike)\b", re.IGNORECASE), "โซนต้าน-รับสำคัญ"),
]

ARTICLE_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9,th;q=0.8",
}


def _clean_html(raw: str) -> str:
    txt = html.unescape(raw or "")
    txt = re.sub(r"<script\b[^>]*>.*?</script>", " ", txt, flags=re.IGNORECASE | re.DOTALL)
    txt = re.sub(r"<style\b[^>]*>.*?</style>", " ", txt, flags=re.IGNORECASE | re.DOTALL)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = re.sub(r"\s+", " ", txt).strip()
    return txt


def _polish_thai_finance(text: str) -> str:
    txt = _clean_html(text)
    # Strip Thai news agency prefix datelines like "สำนักข่าวอินโฟเควสท์ (5 ธ.ค. 69)--"
    txt = re.sub(r"^สำนักข่าวอินโฟเควสท์\s*\([^)]{2,30}\)\s*[-–—]{1,3}\s*", "", txt)
    txt = re.sub(r"^\([^)]{2,24}\)\s*[-–—]{1,2}\s*", "", txt)
    for pat, repl in THAI_FINANCE_GLOSSARY:
        txt = pat.sub(repl, txt)
    txt = re.sub(r"\s+([,.;:!?])", r"\1", txt)
    txt = re.sub(r"\s{2,}", " ", txt).strip()
    return txt


def _norm_key(text: str) -> str:
    return re.sub(r"[\W_]+", "", (text or "").lower())[:72]


def _extract_paragraphs_from_html(raw_html: str, lang: str = "en", title: str = "") -> list[str]:
    if not raw_html:
        return []
    work = html.unescape(raw_html)
    # Strip noisy layout containers when present
    work = re.sub(
        r"<(script|style|noscript|nav|header|footer|aside|form|button|figure|figcaption|svg)\b[^>]*>.*?</\1>",
        " ",
        work,
        flags=re.IGNORECASE | re.DOTALL,
    )
    # Prefer <article> or <main> if present and rich
    art_m = re.search(r"<article\b[^>]*>(.*?)</article>", work, flags=re.IGNORECASE | re.DOTALL)
    if art_m and len(art_m.group(1)) > 350:
        work = art_m.group(1)

    # Cut off FXStreet / publisher generic FAQ & related blocks at the bottom
    faq_m = re.search(r"<h[2-4][^>]*>[^<]*(?:FAQs?|Frequently Asked|Related Articles|ข่าวที่เกี่ยวข้อง)", work, flags=re.IGNORECASE)
    if faq_m and faq_m.start() > 260:
        work = work[: faq_m.start()]

    blocks: list[str] = []
    # Extract explicit <p> / <li> tags first
    p_matches = re.findall(r"<(?:p|li)\b[^>]*>(.*?)</(?:p|li)>", work, flags=re.IGNORECASE | re.DOTALL)
    if len(p_matches) >= 2:
        raw_blocks = p_matches
    else:
        split_html = re.sub(r"</(?:p|div|li|h[1-6]|blockquote)>|<br\s*/?>", "\n\n", work, flags=re.IGNORECASE)
        raw_blocks = re.split(r"\n{2,}", split_html)

    title_k = _norm_key(title)
    min_len = 28 if lang == "th" else 42
    seen: set[str] = set()
    for blk in raw_blocks:
        clean = _clean_html(blk)
        clean = re.sub(r"^สำนักข่าวอินโฟเควสท์\s*\([^)]{2,30}\)\s*[-–—]{1,3}\s*", "", clean)
        if len(clean) < min_len:
            continue
        if BOILERPLATE_RE.search(clean):
            continue
        k = _norm_key(clean)
        if not k or k in seen:
            continue
        if title_k and (k == title_k or (len(title_k) >= 24 and k.startswith(title_k) and len(clean) < len(title) + 25)):
            continue
        seen.add(k)
        blocks.append(clean)
        if len(blocks) >= 14:
            break
    return blocks


def _fetch_article_paragraphs(url: str, lang: str, title: str) -> list[str]:
    try:
        r = httpx.get(url, headers=ARTICLE_HEADERS, timeout=10.0, follow_redirects=True)
        if r.status_code != 200 or not r.text:
            return []
        paras = _extract_paragraphs_from_html(r.text, lang=lang, title=title)
        if paras:
            return paras
        # Fallback to og:description / meta description
        m = re.search(
            r'<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]{50,600})"',
            r.text,
            flags=re.IGNORECASE,
        )
        if m:
            desc = _clean_html(m.group(1))
            if desc and _norm_key(desc) != _norm_key(title):
                return [desc]
    except Exception:
        pass
    return []


def _trim_clean(text: str, max_chars: int = 440) -> str:
    txt = _clean_html(text)
    if len(txt) <= max_chars:
        return txt
    cut = txt[:max_chars]
    # Prefer ending at a clean sentence end or whitespace (never slicing mid-word!)
    for sep in (". ", "। ", " "):
        idx = cut.rfind(sep)
        if idx >= int(max_chars * 0.55):
            return cut[:idx].rstrip(" ,;:-") + ("." if sep == ". " else "…")
    return cut.rstrip(" ,;:-") + "…"


def _split_into_sentences(text: str, lang: str = "en") -> list[str]:
    txt = _clean_html(text)
    if not txt:
        return []
    if lang == "th":
        # Never split Thai on '.' (breaks ธ.ค., น.ส., 1., etc.); split long prose cleanly on natural spaces
        if len(txt) <= 230:
            return [txt]
        out: list[str] = []
        cur = txt
        while len(cur) > 230:
            cut = cur.rfind(" ", 120, 230)
            if cut < 80:
                cut = cur.find(" ", 190)
            if cut <= 0:
                break
            out.append(cur[:cut].strip())
            cur = cur[cut:].strip()
        if cur:
            out.append(cur)
        return out or [txt]
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(])", txt) if p.strip()]
    return parts or [txt]


def _select_signal_paragraphs(paras: list[str], lang: str, max_paras: int = 4) -> list[str]:
    if not paras:
        return []
    # If there is only 1 long paragraph, break it into 2-3 readable paragraphs
    if len(paras) == 1 and len(paras[0]) >= 260:
        sents = _split_into_sentences(paras[0], lang=lang)
        if len(sents) >= 3:
            grouped: list[str] = []
            buf = ""
            for s in sents:
                if buf and len(buf) + len(s) > (260 if lang == "th" else 340):
                    grouped.append(buf.strip())
                    buf = s
                else:
                    buf = f"{buf} {s}".strip()
            if buf:
                grouped.append(buf.strip())
            if len(grouped) >= 2:
                paras = grouped

    if len(paras) <= max_paras:
        return [_trim_clean(p, 440) for p in paras]

    # Always keep the lead paragraph (index 0), then score remaining paragraphs for signal
    scored: list[tuple[int, int]] = []
    for idx in range(1, min(len(paras), 10)):
        p = paras[idx]
        score = 0
        if GOLD_KW.search(p):
            score += 4
        if MACRO_KW.search(p):
            score += 3
        if re.search(r"\d+(?:\.\d+)?%|\$\d|\d{1,3},\d{3}|bps|จุด", p):
            score += 2
        if 80 <= len(p) <= 380:
            score += 1
        scored.append((score, idx))
    top_rest = sorted(scored, key=lambda x: (-x[0], x[1]))[: max_paras - 1]
    chosen_idxs = [0] + sorted(i for _, i in top_rest)
    return [_trim_clean(paras[i], 440) for i in chosen_idxs]


def _first_sentences(text: str, max_chars: int = 230) -> str:
    txt = _clean_html(text)
    if len(txt) <= max_chars:
        return txt
    cut = txt[:max_chars]
    last_dot = max(cut.rfind(". "), cut.rfind(" "))
    return (cut[:last_dot] if last_dot > 60 else cut).rstrip(" ,.") + "…"


def _classify_category(title: str, summary: str, kind: str, lang: str) -> str:
    blob = f"{title} {summary}"
    if kind == "insight":
        return "เจาะลึก"
    if GOLD_KW.search(blob):
        return "ทองคำ"
    if MACRO_KW.search(blob):
        return "เศรษฐกิจ"
    if COMM_KW.search(blob):
        return "สินค้าโภคภัณฑ์"
    if FX_KW.search(blob):
        return "สกุลเงิน"
    return "ทองคำ" if lang == "th" and GOLD_KW.search(title) else "เศรษฐกิจ"


def _classify_gold_impact(title: str, summary: str) -> str:
    blob = f"{title} {summary}"
    if BULL_GOLD_KW.search(blob):
        return "bullish"
    if BEAR_GOLD_KW.search(blob):
        return "bearish"
    return "watch"


def _translate_en_to_th(text: str) -> str:
    """Translate English text (up to ~1,150 chars per chunk) preserving paragraph breaks."""
    if not text or not text.strip():
        return ""
    cleaned = text.strip()
    if len(cleaned) <= 1150:
        chunks = [cleaned]
    else:
        chunks = []
        buf = ""
        for para in cleaned.split("\n\n"):
            if buf and len(buf) + len(para) + 2 > 1100:
                chunks.append(buf)
                buf = para[:1100]
            else:
                buf = f"{buf}\n\n{para}".strip() if buf else para[:1100]
        if buf:
            chunks.append(buf)

    translated_chunks: list[str] = []
    for ch in chunks:
        try:
            r = httpx.post(
                "https://translate.googleapis.com/translate_a/single",
                params={"client": "gtx", "sl": "en", "tl": "th", "dt": "t"},
                data={"q": ch},
                headers={"User-Agent": RSS_HEADERS["User-Agent"]},
                timeout=12.0,
            )
            if r.status_code != 200:
                translated_chunks.append(ch)
                continue
            data = r.json()
            parts = [seg[0] for seg in (data[0] or []) if isinstance(seg, list) and seg and seg[0]]
            joined = "".join(parts).strip()
            translated_chunks.append(joined or ch)
        except Exception:
            translated_chunks.append(ch)
    return "\n\n".join(translated_chunks)


def _summarize_with_gemini(title_raw: str, raw_paras: list[str], source: str, category: str, impact: str, lang: str) -> dict[str, Any] | None:
    """Optional Tier-1 Gemini Flash editorial summarizer (OFF by default under ฿0 Free-First policy; opt-in via USE_PAID_GEMINI_API=1)."""
    if (os.getenv("USE_PAID_GEMINI_API") or "0").strip() != "1":
        return None
    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not api_key or not raw_paras:
        return None
    excerpt = "\n\n".join(raw_paras[:5])[:2400]
    prompt = (
        "คุณคือบรรณาธิการข่าวการเงินและทองคำของ Trade Like a Boss เขียนสรุปข่าวภาษาไทยที่สุขุม ลุ่มลึก อ่านง่าย ไม่มีอีโมจิ ไม่ขายฝัน และห้ามใส่คำว่า CME, OI, Open Interest, GEX, Max Pain, ดูแลพอร์ต\n"
        f"แหล่งข่าว: {source} | หมวด: {category} | ทิศทางทองเบื้องต้น: {impact} | ภาษาต้นฉบับ: {lang}\n"
        f"พาดหัวต้นฉบับ: {title_raw}\n"
        f"เนื้อหาต้นฉบับ:\n{excerpt}\n\n"
        'ตอบเป็น JSON Object เท่านั้นด้วยคีย์: '
        '{"title_th": "พาดหัวไทยกระชับอ่านลื่น", "summary_th": "สรุปย่อ 2-3 ประโยค 140-230 ตัวอักษร ไม่ซ้ำพาดหัว", '
        '"key_points_th": ["ประเด็น 1", "ประเด็น 2", "ประเด็น 3"], '
        '"body_th": ["ย่อหน้า 1", "ย่อหน้า 2", "ย่อหน้า 3"], '
        '"gold_takeaway_th": "มุมมองผลกระทบต่อทองคำโลก XAU/USD และทองแท่งไทย 96.5% + สิ่งที่เทรดเดอร์ควรจับตา 1-2 ประโยค"}'
    )
    try:
        r = httpx.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={api_key}",
            json={
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.25, "responseMimeType": "application/json"},
            },
            timeout=18.0,
        )
        if r.status_code != 200:
            return None
        cand = ((r.json().get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
        raw_txt = str(cand[0].get("text") or "").strip() if cand else ""
        if not raw_txt:
            return None
        parsed = json.loads(raw_txt)
        if not isinstance(parsed, dict):
            return None
        t_th = _polish_thai_finance(str(parsed.get("title_th") or ""))
        s_th = _polish_thai_finance(str(parsed.get("summary_th") or ""))
        kp = [_polish_thai_finance(str(x)) for x in (parsed.get("key_points_th") or []) if str(x).strip()][:4]
        bd = [_polish_thai_finance(str(x)) for x in (parsed.get("body_th") or []) if str(x).strip()][:4]
        gt = _polish_thai_finance(str(parsed.get("gold_takeaway_th") or ""))
        if t_th and s_th and _norm_key(s_th) != _norm_key(t_th) and len(kp) >= 2 and len(bd) >= 2 and gt:
            return {"title_th": t_th, "summary_th": s_th, "key_points_th": kp, "body_th": bd, "gold_takeaway_th": gt}
    except Exception:
        return None
    return None


def _build_gold_takeaway_th(title_blob: str, body_blob: str, category: str, impact: str) -> str:
    blob = f"{title_blob} {body_blob}"
    has_fed = bool(re.search(r"fed|fomc|powell|warsh|ดอกเบี้ย|เฟด|ธนาคารกลาง", blob, re.IGNORECASE))
    has_infl = bool(re.search(r"cpi|pce|inflation|เงินเฟ้อ", blob, re.IGNORECASE))
    has_jobs = bool(re.search(r"nfp|payroll|jobless|unemployment|labor|จ้างงาน|แรงงาน", blob, re.IGNORECASE))
    has_baht = bool(re.search(r"บาท|ธปท|กนง|ทองแท่ง|สมาคมค้าทอง", blob, re.IGNORECASE))
    has_oil_geo = bool(re.search(r"oil|crude|opec|war|geopolit|tariff|น้ำมัน|สงคราม|ภาษีนำเข้า|ภูมิรัฐศาสตร์", blob, re.IGNORECASE))

    if has_baht:
        watch = "จับตาค่าเงินบาท USD/THB ควบคู่ราคาทองโลก XAU/USD เพราะหากบาทอ่อนจะช่วยพยุงราคาทองแท่งไทย 96.5% เพิ่มขึ้นอีกชั้น"
    elif has_fed or has_infl or has_jobs:
        watch = "จับตาปฏิกิริยาบอนด์ยีลด์สหรัฐฯ (US10Y) และดัชนีดอลลาร์ (DXY) หลังข่าว เพื่อยืนยันทิศทาง XAU/USD และแรงส่งต่อทองแท่งไทย 96.5%"
    elif has_oil_geo:
        watch = "จับตาแรงซื้อสินทรัพย์ปลอดภัยและแนวโน้มเงินเฟ้อจากราคาพลังงาน ซึ่งมักหนุนความผันผวนของทั้ง XAU/USD และทองแท่งไทย"
    else:
        watch = "ติดตามการปิดแท่ง H1/H4 บน XAU/USD ควบคู่ค่าเงินบาทเพื่อประเมินผลกระทบจริงต่อราคาทองแท่งไทย 96.5%"

    if impact == "bullish":
        return f"โทนข่าวเอียงหนุนทองคำ (XAU/USD) จากแรงกดดันดอลลาร์หรือความต้องการสินทรัพย์ปลอดภัย — {watch}"
    if impact == "bearish":
        return f"โทนข่าวเอียงกดดันทองคำ (XAU/USD) จากแรงหนุนดอลลาร์/บอนด์ยีลด์หรือแรงขายทำกำไร — {watch}"
    if category == "เจาะลึก":
        return f"มุมมองเชิงโครงสร้างช่วยวางกรอบความเสี่ยงก่อนตลาดเลือกทาง — {watch}"
    return f"ข่าวนี้ส่งผลต่อความคาดหวังตลาดมหภาคและทิศทางดอลลาร์ในระยะสั้น — {watch}"


def _build_structured_thai_article(
    title_raw: str,
    raw_paras: list[str],
    source: str,
    category: str,
    impact: str,
    lang: str,
) -> dict[str, Any]:
    """2-Tier Thai summarizer (Tier 1 Gemini if API key present; Tier 2 free zero-key cloud default)."""
    selected_paras = _select_signal_paragraphs(raw_paras, lang=lang, max_paras=4)

    # Tier 1: Optional Gemini Flash
    gem = _summarize_with_gemini(title_raw, selected_paras, source, category, impact, lang)
    if gem:
        total_chars = sum(len(p) for p in gem["body_th"]) + sum(len(k) for k in gem["key_points_th"])
        gem["read_minutes"] = max(1, min(3, round(total_chars / 550) or 1))
        return gem

    # Tier 2: Free standalone cloud summarizer + Thai financial glossary polish
    if lang == "th":
        title_th = _polish_thai_finance(title_raw)
        body_th = [_polish_thai_finance(p) for p in selected_paras if _polish_thai_finance(p)]
    else:
        title_th = _polish_thai_finance(_translate_en_to_th(title_raw))
        if selected_paras:
            joined = "\n\n".join(selected_paras)
            translated = _translate_en_to_th(joined)
            raw_th_paras = [p.strip() for p in re.split(r"\n+", translated) if p.strip()]
            body_th = [_polish_thai_finance(p) for p in raw_th_paras if len(_polish_thai_finance(p)) >= 25]
        else:
            body_th = []

    # Deduplicate paragraphs against title and against each other
    t_norm = _norm_key(title_th)
    clean_body: list[str] = []
    seen_b: set[str] = set()
    for p in body_th:
        nk = _norm_key(p)
        if not nk or nk == t_norm or nk in seen_b:
            continue
        seen_b.add(nk)
        clean_body.append(_trim_clean(p, 440))
        if len(clean_body) >= 4:
            break

    # If a single long Thai paragraph came back, split cleanly into 2 balanced paragraphs
    if len(clean_body) == 1 and len(clean_body[0]) >= 220:
        sp = _split_into_sentences(clean_body[0], lang="th")
        if len(sp) >= 2:
            mid = max(1, len(sp) // 2)
            p1 = " ".join(sp[:mid]).strip()
            p2 = " ".join(sp[mid:]).strip()
            if len(p1) >= 40 and len(p2) >= 40:
                clean_body = [p1, p2]

    gold_takeaway_th = _build_gold_takeaway_th(f"{title_raw} {title_th}", " ".join(clean_body), category, impact)

    # Guarantee >= 2 readable paragraphs even on brief flash wires (contextual explanation, zero fabricated numbers)
    if not clean_body:
        clean_body = [
            f"รายงานจาก {source} ระบุประเด็นสำคัญในหมวด{category} เกี่ยวกับ {title_th} ซึ่งเป็นปัจจัยที่นักลงทุนในตลาดทองคำและอัตราแลกเปลี่ยนกำลังติดตามอย่างใกล้ชิด",
            gold_takeaway_th,
        ]
    elif len(clean_body) == 1:
        clean_body.append(
            f"ภาพรวมจากแหล่งข่าว {source} สะท้อนจังหวะการปรับมุมมองของตลาดในหมวด{category} ซึ่งเทรดเดอร์ควรนำข้อมูลนี้ไปเทียบกับโซนแนวรับ–ต้านและตัวเลขเศรษฐกิจสหรัฐฯ ก่อนตัดสินใจ"
        )

    # Build concise 2-3 sentence summary_th (140-240 chars, never identical to title_th)
    lead_pool = clean_body[0]
    if len(lead_pool) < 130 and len(clean_body) > 1:
        lead_pool = f"{clean_body[0]} {clean_body[1]}"
    summary_th = _first_sentences(lead_pool, max_chars=235)
    if not summary_th or _norm_key(summary_th) == t_norm:
        summary_th = _first_sentences(clean_body[-1], max_chars=235)

    # Build 3-4 distinct bullet key points
    key_points: list[str] = []
    seen_kp: set[str] = set()
    for p in clean_body:
        sents = _split_into_sentences(p, lang="th")
        cand = sents[0] if sents else p
        cand = _first_sentences(cand, max_chars=155).lstrip("-•*· ")
        ck = _norm_key(cand)
        if len(cand) >= 24 and ck and ck not in seen_kp and ck != t_norm:
            seen_kp.add(ck)
            key_points.append(cand)
        if len(key_points) >= 3:
            break
    if len(key_points) < 3:
        for p in clean_body:
            for s in _split_into_sentences(p, lang="th")[1:]:
                cand = _first_sentences(s, max_chars=155).lstrip("-•*· ")
                ck = _norm_key(cand)
                if len(cand) >= 24 and ck and ck not in seen_kp and ck != t_norm:
                    seen_kp.add(ck)
                    key_points.append(cand)
                if len(key_points) >= 3:
                    break
            if len(key_points) >= 3:
                break
    # Always add concise gold-angle key point if we still have < 3 bullets
    if len(key_points) < 3:
        gt_short = _first_sentences(gold_takeaway_th, max_chars=155)
        if _norm_key(gt_short) not in seen_kp:
            key_points.append(gt_short)

    total_chars = sum(len(p) for p in clean_body) + sum(len(k) for k in key_points)
    read_minutes = max(1, min(3, round(total_chars / 550) or 1))

    return {
        "title_th": title_th,
        "summary_th": summary_th,
        "key_points_th": key_points[:4],
        "body_th": clean_body[:4],
        "gold_takeaway_th": gold_takeaway_th,
        "read_minutes": read_minutes,
    }


def _parse_rss_feed(url: str, source: str, kind: str, lang: str, limit: int, fetch_html: bool) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    try:
        r = httpx.get(url, headers=RSS_HEADERS, timeout=14.0, follow_redirects=True)
        r.raise_for_status()
        root = ET.fromstring(r.content)
        nodes = root.findall(".//item")
        for node in nodes[:limit]:
            title = _clean_html(node.findtext("title") or "")
            link = (node.findtext("link") or "").strip()
            content_raw = node.findtext(CONTENT_NS) or ""
            desc_raw = node.findtext("description") or ""
            pub = (node.findtext("pubDate") or "").strip()
            if not title or not link.startswith("http"):
                continue

            # Extract full clean paragraphs from content:encoded first, then description
            paras = _extract_paragraphs_from_html(content_raw, lang=lang, title=title)
            if len(paras) < 2:
                desc_paras = _extract_paragraphs_from_html(desc_raw, lang=lang, title=title)
                if len(desc_paras) > len(paras):
                    paras = desc_paras
            if not paras:
                plain_desc = _clean_html(desc_raw)
                if plain_desc and _norm_key(plain_desc) != _norm_key(title) and len(plain_desc) >= 35:
                    paras = [plain_desc]

            # Relevance filter for broad general-economy/finance feeds
            if source in ("ForexLive", "CNBC Economy", "ประชาชาติธุรกิจ", "InfoQuest"):
                blob = f"{title} {' '.join(paras[:2])}"
                if not RELEVANT_NEWS_KW.search(blob):
                    continue

            try:
                dt = parsedate_to_datetime(pub)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                iso = dt.astimezone(THAI_TZ).isoformat(timespec="seconds")
                ts = dt.timestamp()
            except Exception:
                now_ict = datetime.now(THAI_TZ)
                iso = now_ict.isoformat(timespec="seconds")
                ts = now_ict.timestamp()

            items.append(
                {
                    "url": link,
                    "source": source,
                    "kind": kind,
                    "lang": lang,
                    "fetch_html": fetch_html,
                    "title_raw": title,
                    "raw_paras": paras,
                    "summary_raw": _first_sentences(" ".join(paras[:2]), max_chars=240) if paras else "",
                    "published_at": iso,
                    "ts": ts,
                }
            )
    except Exception as exc:
        print(f"Warning: RSS fetch failed for {source} ({kind}): {type(exc).__name__}: {exc}")
    return items


def build_news_wire(
    out_path: Path,
    scrub_fn: Callable[[Any], Any],
    find_blocked_fn: Callable[[Any], str | None],
) -> dict[str, Any]:
    """Build rich in-site Thai-summarized news wire (summary_version=2) with URL/ID cache."""
    cache_by_url: dict[str, dict[str, Any]] = {}
    if out_path.exists():
        try:
            prev = json.loads(out_path.read_text(encoding="utf-8-sig"))
            for it in prev.get("items") or []:
                if (
                    isinstance(it, dict)
                    and it.get("url")
                    and it.get("summary_version") == 2
                    and it.get("title_th")
                    and it.get("summary_th")
                    and len(it.get("key_points_th") or []) >= 2
                    and len(it.get("body_th") or []) >= 2
                    and it.get("gold_takeaway_th")
                ):
                    cache_by_url[str(it["url"])] = it
        except Exception:
            pass

    raw_all: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(_parse_rss_feed, *cfg) for cfg in RSS_SOURCES]
        for f in futs:
            raw_all.extend(f.result())

    # Supplemental Google News Thai Gold only if Thai finance/gold items from Prachachat + InfoQuest < 3
    thai_real_count = sum(1 for x in raw_all if x["lang"] == "th")
    if thai_real_count < 3:
        raw_all.extend(_parse_rss_feed(*THAI_GOLD_FALLBACK_FEED)[:3])

    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    unique: list[dict[str, Any]] = []
    for it in raw_all:
        u = it["url"]
        t_norm = _norm_key(it["title_raw"])
        if u in seen_urls or (t_norm and t_norm in seen_titles):
            continue
        seen_urls.add(u)
        if t_norm:
            seen_titles.add(t_norm)
        unique.append(it)

    unique.sort(key=lambda x: x["ts"], reverse=True)

    # Balanced selection (~28-34 rich stories across Thai, Gold, Insights, and Macro)
    thai_items = [x for x in unique if x["lang"] == "th"][:10]
    insights = [x for x in unique if x["kind"] == "insight"][:9]
    en_gold = [x for x in unique if x["lang"] == "en" and x["kind"] == "news" and GOLD_KW.search(x["title_raw"] + " " + x["summary_raw"])][:10]
    en_macro = [x for x in unique if x not in thai_items and x not in insights and x not in en_gold][:12]

    selected_map: dict[str, dict[str, Any]] = {}
    for x in thai_items + en_gold + insights + en_macro:
        selected_map[x["url"]] = x
    selected = sorted(selected_map.values(), key=lambda x: x["ts"], reverse=True)[:34]

    def process_item(it: dict[str, Any]) -> dict[str, Any] | None:
        u = it["url"]
        stable_id = hashlib.sha1(u.encode("utf-8")).hexdigest()[:12]
        cached = cache_by_url.get(u)
        if cached:
            item = dict(cached)
            item["id"] = stable_id
            cleaned = scrub_fn(item)
            return None if find_blocked_fn(cleaned) else cleaned

        paras = list(it["raw_paras"])
        total_raw_len = sum(len(p) for p in paras)
        if it["fetch_html"] and (len(paras) < 3 or total_raw_len < 450):
            fetched = _fetch_article_paragraphs(u, lang=it["lang"], title=it["title_raw"])
            if sum(len(p) for p in fetched) > total_raw_len:
                paras = fetched

        cat = _classify_category(it["title_raw"], " ".join(paras[:2]), it["kind"], it["lang"])
        impact = _classify_gold_impact(it["title_raw"], " ".join(paras[:2]))

        art = _build_structured_thai_article(
            title_raw=it["title_raw"],
            raw_paras=paras,
            source=it["source"],
            category=cat,
            impact=impact,
            lang=it["lang"],
        )

        # Re-check gold impact with Thai text too
        impact_final = _classify_gold_impact(f"{it['title_raw']} {art['title_th']}", art["summary_th"])
        item = {
            "id": stable_id,
            "title_th": art["title_th"],
            "title_en": it["title_raw"] if it["lang"] == "en" else "",
            "summary_th": art["summary_th"],
            "key_points_th": art["key_points_th"],
            "body_th": art["body_th"],
            "gold_takeaway_th": art["gold_takeaway_th"],
            "read_minutes": art["read_minutes"],
            "summary_version": 2,
            "category": cat,
            "kind": it["kind"],
            "gold_impact": impact_final,
            "source": it["source"],
            "url": u,
            "published_at": it["published_at"],
        }
        cleaned = scrub_fn(item)
        if find_blocked_fn(cleaned):
            return None
        return cleaned

    processed: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as ex:
        for res in ex.map(process_item, selected):
            if res is not None:
                processed.append(res)

    now_ict = datetime.now(THAI_TZ).isoformat(timespec="seconds")
    active_sources = list(dict.fromkeys(it["source"] for it in processed))
    payload = {
        "updated_at_ict": now_ict,
        "member_safe": True,
        "summary_version": 2,
        "sources": active_sources or ["FXStreet", "ForexLive", "CNBC Economy", "ประชาชาติธุรกิจ", "InfoQuest"],
        "count": len(processed),
        "items": processed,
    }

    if processed:
        # Guard file size <= 260 KB cleanly by capping items if unusually verbose
        raw_json = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
        while len(raw_json.encode("utf-8")) > 255_000 and len(processed) > 24:
            processed.pop()
            payload["count"] = len(processed)
            payload["items"] = processed
            raw_json = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"

        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(raw_json, encoding="utf-8")
        kb = len(raw_json.encode("utf-8")) / 1024.0
        print(f"Wrote {out_path.name}: {len(processed)} Thai-summarized v2 items ({kb:.1f} KB) from {', '.join(active_sources)}")
        return payload

    if out_path.exists():
        try:
            return json.loads(out_path.read_text(encoding="utf-8-sig"))
        except Exception:
            pass
    return payload
