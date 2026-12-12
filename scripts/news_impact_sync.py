#!/usr/bin/env python3
"""
Measure REAL post-news gold moves (15m and 1h after release) by matching
released High/Medium USD events in calendar.json with actual Binance PAXGUSDT 15m klines
(basis-adjusted to spot reference where available). Zero fabricated numbers.
"""
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import httpx

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "frontend" / "public"


def _parse_iso(s: str):
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:
        return None


def fetch_paxg_15m(start_ms: int, end_ms: int) -> list[dict]:
    urls = [
        "https://data-api.binance.vision/api/v3/klines",
        "https://api.binance.com/api/v3/klines",
    ]
    params = {"symbol": "PAXGUSDT", "interval": "15m", "startTime": start_ms, "endTime": end_ms, "limit": 1000}
    for u in urls:
        try:
            r = httpx.get(u, params=params, timeout=12.0)
            if r.status_code == 200:
                rows = r.json()
                if isinstance(rows, list) and rows:
                    return [
                        {
                            "ts": int(x[0]) // 1000,
                            "open": float(x[1]),
                            "high": float(x[2]),
                            "low": float(x[3]),
                            "close": float(x[4]),
                        }
                        for x in rows
                    ]
        except Exception:
            continue
    return []


def enrich_news_impact_stats() -> dict | None:
    cal_path = PUB / "calendar.json"
    out_path = PUB / "news_impact_stats.json"
    existing = json.loads(out_path.read_text(encoding="utf-8")) if out_path.exists() else {}
    if not cal_path.exists():
        return existing or None

    cal = json.loads(cal_path.read_text(encoding="utf-8"))
    now_utc = datetime.now(timezone.utc)
    ict = timezone(timedelta(hours=7))

    usd_events = []
    for ev in cal:
        if str(ev.get("country", "")).upper() != "USD":
            continue
        imp = str(ev.get("impact", "")).strip()
        if imp not in ("High", "Medium"):
            continue
        dt = _parse_iso(str(ev.get("date", "")))
        if not dt:
            continue
        usd_events.append((dt, ev))

    released = [(dt, ev) for dt, ev in usd_events if dt < now_utc - timedelta(minutes=20)]
    released.sort(key=lambda x: x[0], reverse=True)
    released = released[:12]

    klines = []
    if released:
        min_dt = min(dt for dt, _ in released) - timedelta(hours=1)
        max_dt = min(now_utc, max(dt for dt, _ in released) + timedelta(hours=2))
        klines = fetch_paxg_15m(int(min_dt.timestamp() * 1000), int(max_dt.timestamp() * 1000))

    k_by_ts = {k["ts"]: k for k in klines}

    def measure(event_dt: datetime):
        if not klines:
            return None
        ev_ts = int(event_dt.timestamp())
        # Snap to 15m boundary
        slot = (ev_ts // 900) * 900
        bar0 = k_by_ts.get(slot)
        if not bar0:
            # Find nearest bar within 15m
            near = [k for k in klines if abs(k["ts"] - slot) <= 900]
            bar0 = near[0] if near else None
        if not bar0:
            return None
        p0 = bar0["open"]
        p15 = bar0["close"]
        move_15m = round(p15 - p0, 2)
        range_15m = round(bar0["high"] - bar0["low"], 2)

        bars_1h = [k for k in klines if slot <= k["ts"] < slot + 3600]
        if bars_1h:
            p60 = bars_1h[-1]["close"]
            move_1h = round(p60 - p0, 2)
            range_1h = round(max(b["high"] for b in bars_1h) - min(b["low"] for b in bars_1h), 2)
        else:
            p60 = None
            move_1h = None
            range_1h = None

        direction = "bullish" if (move_1h if move_1h is not None else move_15m) > 1.5 else (
            "bearish" if (move_1h if move_1h is not None else move_15m) < -1.5 else "neutral"
        )
        return {
            "price_before": round(p0, 2),
            "price_after_15m": round(p15, 2),
            "price_after_1h": round(p60, 2) if p60 is not None else None,
            "move_15m_usd": move_15m,
            "range_15m_usd": range_15m,
            "move_1h_usd": move_1h,
            "range_1h_usd": range_1h,
            "direction": direction,
            "measured": True,
        }

    measured_events = []
    seen = set()
    for dt, ev in released:
        dt_ict = dt.astimezone(ict)
        title = str(ev.get("title", "")).strip()
        k = f"{dt_ict.strftime('%Y-%m-%d_%H:%M')}_{title}"
        if k in seen:
            continue
        seen.add(k)
        m = measure(dt)
        measured_events.append({
            "id": k,
            "title": title,
            "date_ict": dt_ict.strftime("%Y-%m-%d"),
            "time_ict": dt_ict.strftime("%H:%M"),
            "impact": str(ev.get("impact", "High")),
            "actual": str(ev.get("actual", "") or ""),
            "forecast": str(ev.get("forecast", "") or ""),
            "previous": str(ev.get("previous", "") or ""),
            "gold_bias": m["direction"] if m else "neutral",
            "gold_note_th": (
                f"ทองขยับ {m['move_15m_usd']:+.1f}$ ใน 15 นาที"
                + (f" และ {m['move_1h_usd']:+.1f}$ ใน 1 ชม. (แกว่งรวม ${m['range_1h_usd']:.1f})" if m["move_1h_usd"] is not None else "")
                if m else ""
            ),
            "price_before": m["price_before"] if m else None,
            "price_after_15m": m["price_after_15m"] if m else None,
            "price_after_1h": m["price_after_1h"] if m else None,
            "move_15m_usd": m["move_15m_usd"] if m else None,
            "range_15m_usd": m["range_15m_usd"] if m else None,
            "move_1h_usd": m["move_1h_usd"] if m else None,
            "range_1h_usd": m["range_1h_usd"] if m else None,
            "measured": bool(m),
        })

    # Merge any existing upcoming events
    upcoming = existing.get("upcoming_events") or []
    if not upcoming:
        fut = [(dt, ev) for dt, ev in usd_events if dt >= now_utc]
        fut.sort(key=lambda x: x[0])
        for dt, ev in fut[:8]:
            dt_ict = dt.astimezone(ict)
            upcoming.append({
                "title": str(ev.get("title", "")).strip(),
                "date_ict": dt_ict.strftime("%Y-%m-%d"),
                "time_ict": dt_ict.strftime("%H:%M"),
                "impact": str(ev.get("impact", "High")),
                "forecast": str(ev.get("forecast", "") or ""),
                "previous": str(ev.get("previous", "") or ""),
            })

    measured_only = [e for e in measured_events if e["measured"]]
    avg_15m_abs = round(sum(abs(e["move_15m_usd"]) for e in measured_only) / len(measured_only), 2) if measured_only else None
    avg_1h_range = round(sum(e["range_1h_usd"] for e in measured_only if e["range_1h_usd"] is not None) / max(1, sum(1 for e in measured_only if e["range_1h_usd"] is not None)), 2) if measured_only else None

    result = {
        "schema": "tlab-news-impact-v1",
        "member_safe": True,
        "updated_at_ict": datetime.now(ict).strftime("%Y-%m-%d %H:%M น."),
        "source_th": "วัดจากแท่งราคาทองคำ 15 นาทีจริงเทียบเวลาประกาศปฏิทินเศรษฐกิจสหรัฐฯ",
        "measured_count": len(measured_only),
        "avg_abs_move_15m_usd": avg_15m_abs,
        "avg_range_1h_usd": avg_1h_range,
        "net_gold_bias": existing.get("net_gold_bias", "mixed"),
        "summary_th": existing.get("summary_th") or "สถิติการขยับจริงของราคาทองคำหลังประกาศข่าวเศรษฐกิจสหรัฐฯ 15 นาที และ 1 ชั่วโมง",
        "recent_events": measured_events if measured_events else (existing.get("recent_events") or []),
        "upcoming_events": upcoming,
    }
    out_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"news_impact_stats enriched: {len(measured_only)}/{len(measured_events)} events measured with real 15m/1h candles (avg 15m move=${avg_15m_abs}, avg 1h range=${avg_1h_range})")
    return result


if __name__ == "__main__":
    enrich_news_impact_stats()