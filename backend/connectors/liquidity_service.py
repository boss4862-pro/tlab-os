"""Glue: live candles + private snapshot -> member-safe liquidity map (and smart-money COT)."""
from __future__ import annotations

import asyncio
import time
from typing import Any

import httpx

from backend.connectors.cme_oi_gex import build_cme_oi_gex
from backend.connectors.market_data import HEADERS, fetch_candles, fetch_live_quotes
from backend.engines.liquidity_map import build_liquidity_map, levels_from_oi_model

_TTL = 20.0
_STATE: dict[str, tuple[float, Any]] = {}


async def compute_liquidity_payload(expiry_mode: str = "all") -> dict[str, Any]:
    hit = _STATE.get("liq")
    if hit and time.time() - hit[0] < _TTL:
        return hit[1]

    market, quotes = await asyncio.gather(fetch_candles("XAUUSD", "H1", limit=160), fetch_live_quotes())
    candles = market.get("candles") or []
    spot = float((quotes.get("XAUUSD") or {}).get("price") or market.get("price") or 0.0)
    if spot <= 0 and candles:
        spot = float(candles[-1]["close"])
    if spot <= 0 or not candles:
        return {"zones": [], "spot": spot or None, "as_of": None, "badge": "ไม่มีข้อมูลล่าสุด"}
    ranges = [c["high"] - c["low"] for c in candles[-14:]]
    atr = sum(ranges) / len(ranges)

    try:
        model = build_cme_oi_gex(spot, atr, expiry_mode=expiry_mode)
    except Exception:
        model = None
    levels, max_pain, pivot = levels_from_oi_model(model)
    payload = build_liquidity_map(
        spot=spot,
        atr_h1=atr,
        candles=candles,
        snapshot_levels=levels,
        max_pain_price=max_pain,
        pivot_price=pivot,
        is_estimated=bool(model.get("is_estimated", True)) if model else True,
        as_of=None,  # raw snapshot metadata may carry vendor text/prices; always stamp our own time
    )
    _STATE["liq"] = (time.time(), payload)
    return payload


async def fetch_smart_money_cot(weeks: int = 26) -> dict[str, Any]:
    """Managed Money (funds) vs Commercials (producers/merchants) for COMEX gold, weekly."""
    hit = _STATE.get("cot")
    if hit and time.time() - hit[0] < 1800.0:
        return hit[1]
    url = (
        "https://publicreporting.cftc.gov/resource/72hh-3qpy.json"
        "?$where=cftc_contract_market_code='088691'"
        f"&$order=report_date_as_yyyy_mm_dd%20DESC&$limit={int(weeks)}"
    )
    rows: list[dict[str, Any]] = []
    try:
        async with httpx.AsyncClient(timeout=8.0, headers=HEADERS) as client:
            r = await client.get(url)
            if r.status_code == 200 and isinstance(r.json(), list):
                rows = r.json()
    except Exception:
        rows = []
    payload = build_smart_money_payload(rows)
    if payload["series"]:
        _STATE["cot"] = (time.time(), payload)
    return payload


def build_smart_money_payload(rows: list[dict[str, Any]]) -> dict[str, Any]:
    def f(row: dict[str, Any], *keys: str) -> float:
        for k in keys:
            if row.get(k) not in (None, ""):
                try:
                    return float(row[k])
                except (TypeError, ValueError):
                    continue
        return 0.0

    series = []
    for row in sorted(rows, key=lambda r: r.get("report_date_as_yyyy_mm_dd", "")):
        mm_l = f(row, "m_money_positions_long_all")
        mm_s = f(row, "m_money_positions_short_all")
        cm_l = f(row, "prod_merc_positions_long", "prod_merc_positions_long_all")
        cm_s = f(row, "prod_merc_positions_short", "prod_merc_positions_short_all")
        series.append({
            "date": str(row.get("report_date_as_yyyy_mm_dd", ""))[:10],
            "funds_net": int(mm_l - mm_s),
            "commercial_net": int(cm_l - cm_s),
        })
    out: dict[str, Any] = {
        "schema": "tlab-smart-money-v1",
        "member_safe": True,
        "source": "CFTC COT รายสัปดาห์ (ทองคำ)",
        "series": series,
    }
    if len(series) >= 2:
        last, prev = series[-1], series[-2]
        look = series[-5] if len(series) >= 5 else series[0]
        f_chg, c_chg = last["funds_net"] - look["funds_net"], last["commercial_net"] - look["commercial_net"]
        out["summary"] = {
            "latest_date": last["date"],
            "funds_net": last["funds_net"],
            "commercial_net": last["commercial_net"],
            "funds_week_change": last["funds_net"] - prev["funds_net"],
            "commercial_week_change": last["commercial_net"] - prev["commercial_net"],
            "funds_4w_change": f_chg,
            "commercial_4w_change": c_chg,
            "funds_trend_th": (
                "กองทุนสะสมฝั่งซื้อเพิ่มต่อเนื่อง" if f_chg > 3000
                else "กองทุนทยอยลดฝั่งซื้อ" if f_chg < -3000 else "กองทุนถือสถานะนิ่ง"
            ),
            "commercial_trend_th": (
                "ผู้ผลิตและรายใหญ่ฝั่งป้องกันความเสี่ยงลดการขายลง" if c_chg > 2000
                else "ผู้ผลิตและรายใหญ่ฝั่งป้องกันความเสี่ยงขายเพิ่ม" if c_chg < -2000 else "ผู้ผลิตและรายใหญ่ถือสถานะนิ่ง"
            ),
        }
    return out
