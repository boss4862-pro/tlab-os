#!/usr/bin/env python3
"""Live Economic Calendar (with TradingView past actuals + next-week events),
Past Macro Analysis synthesis, and Thai-translated Live Market News Wire.

Zero synthetic numbers. Every public string is scrubbed through the caller's compliance filter.
"""
from __future__ import annotations

import html
import json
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
# Live Thai-Translated Market News Wire (FXStreet + Investing + Thai Gold)
# ---------------------------------------------------------------------------
RSS_SOURCES = [
    ("https://www.fxstreet.com/rss/news", "FXStreet", "news", "en", 24),
    ("https://www.fxstreet.com/rss/analysis", "FXStreet", "insight", "en", 16),
    ("https://www.investing.com/rss/news_11.rss", "Investing", "news", "en", 10),
    (
        "https://news.google.com/rss/search?q=%E0%B8%A3%E0%B8%B2%E0%B8%84%E0%B8%B2%E0%B8%97%E0%B8%AD%E0%B8%87+OR+XAUUSD&hl=th&gl=TH&ceid=TH:th",
        "ข่าวทองไทย",
        "news",
        "th",
        12,
    ),
]

GOLD_KW = re.compile(r"gold|xau|bullion|precious|ทองคำ|ราคาทอง|ทองแท่ง|สมาคมค้าทอง", re.IGNORECASE)
MACRO_KW = re.compile(r"fed|fomc|powell|warsh|cpi|pce|nfp|payroll|inflation|gdp|treasury|yield|jobless|ism|central bank|ดอกเบี้ย|เงินเฟ้อ|เฟด|เศรษฐกิจ", re.IGNORECASE)
FX_KW = re.compile(r"eur/usd|gbp/usd|usd/jpy|aud/usd|usd/cad|dxy|dollar|yen|euro|pound|forex|บาท|ดอลลาร์", re.IGNORECASE)
COMM_KW = re.compile(r"silver|oil|wti|brent|crude|copper|commodity|commodities|น้ำมัน|โลหะเงิน", re.IGNORECASE)

BULL_GOLD_KW = re.compile(r"gold.*(rise|rally|jump|surge|gain|climbs|high|rebound|bid|support|bullish)|dollar.*(fall|drop|weak|slip)|rate cut|safe[- ]haven|ทอง.*(พุ่ง|ขึ้น|บวก|ดีด|นิวไฮ)|ดอลลาร์อ่อน", re.IGNORECASE)
BEAR_GOLD_KW = re.compile(r"gold.*(fall|drop|slip|sink|slide|retreat|pressure|bearish|down|loses)|dollar.*(rally|surge|strong|gain)|hawkish|yields? (rise|jump|surge)|ทอง.*(ร่วง|ลง|ลบ|ย่อ|ปรับลด)|ดอลลาร์แข็ง", re.IGNORECASE)


def _clean_html(raw: str) -> str:
    txt = html.unescape(raw or "")
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = re.sub(r"\s+", " ", txt).strip()
    return txt


def _first_sentences(text: str, max_chars: int = 220) -> str:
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
    if lang == "th" or GOLD_KW.search(blob):
        return "ทองคำ"
    if MACRO_KW.search(blob):
        return "เศรษฐกิจ"
    if COMM_KW.search(blob):
        return "สินค้าโภคภัณฑ์"
    if FX_KW.search(blob):
        return "สกุลเงิน"
    return "เศรษฐกิจ"


def _classify_gold_impact(title: str, summary: str) -> str:
    blob = f"{title} {summary}"
    if BULL_GOLD_KW.search(blob):
        return "bullish"
    if BEAR_GOLD_KW.search(blob):
        return "bearish"
    return "watch"


def _translate_en_to_th(text: str) -> str:
    if not text or not text.strip():
        return ""
    try:
        q = urllib.parse.quote(text[:450])
        url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=th&dt=t&q={q}"
        r = httpx.get(url, headers={"User-Agent": RSS_HEADERS["User-Agent"]}, timeout=10.0)
        if r.status_code != 200:
            return text
        data = r.json()
        parts = [seg[0] for seg in (data[0] or []) if isinstance(seg, list) and seg and seg[0]]
        joined = "".join(parts).strip()
        return joined or text
    except Exception:
        return text


def _parse_rss_feed(url: str, source: str, kind: str, lang: str, limit: int) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    try:
        r = httpx.get(url, headers=RSS_HEADERS, timeout=14.0, follow_redirects=True)
        r.raise_for_status()
        root = ET.fromstring(r.content)
        nodes = root.findall(".//item")
        for node in nodes[:limit]:
            title = _clean_html(node.findtext("title") or "")
            link = (node.findtext("link") or "").strip()
            desc = _first_sentences(node.findtext("description") or "")
            pub = (node.findtext("pubDate") or "").strip()
            if not title or not link.startswith("http"):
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
                    "title_raw": title,
                    "summary_raw": desc if desc.lower() != title.lower() else "",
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
    """Build live Thai-translated news wire with URL-based translation cache and compliance scrubbing."""
    cache_by_url: dict[str, dict[str, Any]] = {}
    if out_path.exists():
        try:
            prev = json.loads(out_path.read_text(encoding="utf-8-sig"))
            for it in prev.get("items") or []:
                if isinstance(it, dict) and it.get("url") and it.get("title_th"):
                    cache_by_url[str(it["url"])] = it
        except Exception:
            pass

    raw_all: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = [ex.submit(_parse_rss_feed, *cfg) for cfg in RSS_SOURCES]
        for f in futs:
            raw_all.extend(f.result())

    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    unique: list[dict[str, Any]] = []
    for it in raw_all:
        u = it["url"]
        t_norm = re.sub(r"\W+", "", it["title_raw"].lower())[:64]
        if u in seen_urls or (t_norm and t_norm in seen_titles):
            continue
        seen_urls.add(u)
        if t_norm:
            seen_titles.add(t_norm)
        unique.append(it)

    unique.sort(key=lambda x: x["ts"], reverse=True)
    thai_gold = [x for x in unique if x["lang"] == "th"][:10]
    insights = [x for x in unique if x["kind"] == "insight"][:12]
    en_gold = [x for x in unique if x["lang"] == "en" and x["kind"] == "news" and GOLD_KW.search(x["title_raw"] + " " + x["summary_raw"])][:12]
    en_rest = [x for x in unique if x not in thai_gold and x not in insights and x not in en_gold][:10]

    selected_map: dict[str, dict[str, Any]] = {}
    for x in thai_gold + en_gold + insights + en_rest:
        selected_map[x["url"]] = x
    selected = sorted(selected_map.values(), key=lambda x: x["ts"], reverse=True)[:42]

    def process_item(it: dict[str, Any]) -> dict[str, Any] | None:
        u = it["url"]
        cached = cache_by_url.get(u)
        if it["lang"] == "th":
            title_th = it["title_raw"]
            summary_th = it["summary_raw"]
            title_en = ""
        elif cached and cached.get("title_th"):
            title_th = str(cached["title_th"])
            summary_th = str(cached.get("summary_th") or "")
            title_en = it["title_raw"]
        else:
            title_en = it["title_raw"]
            title_th = _translate_en_to_th(it["title_raw"])
            summary_th = _translate_en_to_th(it["summary_raw"]) if it["summary_raw"] else ""

        cat = _classify_category(it["title_raw"], it["summary_raw"], it["kind"], it["lang"])
        impact = _classify_gold_impact(it["title_raw"] + " " + title_th, it["summary_raw"] + " " + summary_th)
        item = {
            "id": str(abs(hash(u)) % (10**10)),
            "title_th": title_th,
            "title_en": title_en,
            "summary_th": summary_th,
            "category": cat,
            "kind": it["kind"],
            "gold_impact": impact,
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
    payload = {
        "updated_at_ict": now_ict,
        "member_safe": True,
        "sources": ["FXStreet", "Investing", "ข่าวทองไทย"],
        "count": len(processed),
        "items": processed,
    }

    if processed:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {out_path.name}: {len(processed)} Thai-ready news & insight items")
        return payload

    if out_path.exists():
        try:
            return json.loads(out_path.read_text(encoding="utf-8-sig"))
        except Exception:
            pass
    return payload
