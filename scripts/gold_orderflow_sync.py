#!/usr/bin/env python3
"""24/7 Gold Perpetual & Order Flow snapshot fetcher (Binance Futures + Gate.io + Bybit).

100% public exchange endpoints, graceful per-venue fallback (if Binance returns 451 on US runners,
Gate.io + Bybit still succeed cleanly), and zero blocked compliance wording.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

THAI_TZ = timezone(timedelta(hours=7))
HTTP_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
}


def _f(v: Any, default: float = 0.0) -> float:
    try:
        x = float(v)
        return x if x == x else default
    except (TypeError, ValueError):
        return default


def _get_json(url: str, timeout: float = 10.0) -> Any:
    try:
        r = httpx.get(url, headers=HTTP_HEADERS, timeout=timeout)
        if r.status_code != 200:
            return None
        return r.json()
    except Exception:
        return None


def _diagnose_regime(price_chg_pct: float, oi_chg_pct: float) -> dict[str, str]:
    p_up = price_chg_pct >= 0.25
    p_dn = price_chg_pct <= -0.25
    o_up = oi_chg_pct >= 0.5
    o_dn = oi_chg_pct <= -0.5

    if p_up and o_up:
        return {
            "code": "new_longs",
            "label_th": "แรงซื้อใหม่หนุนขึ้น (New Longs)",
            "detail_th": "ราคาขึ้นพร้อมสัญญาคงค้างเพิ่ม สะท้อนเม็ดเงินใหม่ไหลเข้าเปิดฝั่งซื้อต่อเนื่อง",
        }
    if p_up and o_dn:
        return {
            "code": "short_covering",
            "label_th": "ฝั่งขายปิดหนี (Short Covering)",
            "detail_th": "ราคาดีดขึ้นแต่สัญญาคงค้างลดลง เกิดจากการปิดสถานะขายเดิมมากกว่าการไล่ซื้อใหม่ ต้องระวังแรงแผ่วที่แนวต้าน",
        }
    if p_dn and o_up:
        return {
            "code": "new_shorts",
            "label_th": "แรงขายใหม่กดลง (New Shorts)",
            "detail_th": "ราคาปรับลงพร้อมสัญญาคงค้างเพิ่ม สะท้อนแรงเปิดฝั่งขายใหม่เข้ากดดันตลาด",
        }
    if p_dn and o_dn:
        return {
            "code": "long_liquidation",
            "label_th": "ฝั่งซื้อยอมตัดขาดทุน (Long Unwind)",
            "detail_th": "ราคาลงพร้อมสัญญาคงค้างหดตัว เกิดจากการปิดหนีหรือบังคับปิดฝั่งซื้อ เมื่อล้างเสร็จมักเริ่มตั้งฐานใหม่ได้",
        }
    return {
        "code": "balanced",
        "label_th": "สะสมกำลังสมดุล (Balanced)",
        "detail_th": "ราคาและปริมาณสัญญาคงค้างเคลื่อนไหวในกรอบแคบ ยังไม่เห็นการเร่งเปิดสถานะฝ่ายเดียวชัดเจน",
    }


def _diagnose_crowding(funding_8h: float, whale_long_pct: float, retail_long_pct: float) -> dict[str, str]:
    if funding_8h >= 0.00025 or (funding_8h >= 0.0001 and retail_long_pct >= 68):
        return {"level": "crowded_long", "label_th": "ฝั่งซื้อเริ่มแออัด (ระวังย่อล้างฝั่งซื้อ)"}
    if funding_8h <= -0.0002 or (funding_8h <= -0.00008 and retail_long_pct <= 36):
        return {"level": "crowded_short", "label_th": "ฝั่งขายเริ่มแออัด (ระวังดีดบีบฝั่งขาย)"}
    if whale_long_pct >= 65 and retail_long_pct <= 45:
        return {"level": "normal", "label_th": "รายใหญ่เอียงซื้อสวนรายย่อย (ยังไม่แออัด)"}
    return {"level": "normal", "label_th": "ค่า Funding สมดุล (ตลาดไม่เอียงสุดขีด)"}


def fetch_gold_orderflow(last_spot_close: float | None = None) -> dict[str, Any]:
    """Fetch 24/7 Gold Perpetual Order Flow from Binance Futures, Gate.io, and Bybit."""
    now_ict = datetime.now(THAI_TZ).isoformat(timespec="seconds")

    urls = {
        "bin_24h": "https://fapi.binance.com/fapi/v1/ticker/24hr?symbol=XAUUSDT",
        "bin_prem": "https://fapi.binance.com/fapi/v1/premiumIndex?symbol=XAUUSDT",
        "bin_pos": "https://fapi.binance.com/fapi/v1/openInterest?symbol=XAUUSDT",
        "bin_posh": "https://fapi.binance.com/futures/data/openInterestHist?symbol=XAUUSDT&period=1h&limit=12",
        "bin_gls": "https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=XAUUSDT&period=1h&limit=6",
        "bin_tls": "https://fapi.binance.com/futures/data/topLongShortPositionRatio?symbol=XAUUSDT&period=1h&limit=6",
        "bin_tak": "https://fapi.binance.com/futures/data/takerlongshortRatio?symbol=XAUUSDT&period=1h&limit=12",
        "gate_tk": "https://api.gateio.ws/api/v4/futures/usdt/tickers?contract=XAU_USDT",
        "gate_st": "https://api.gateio.ws/api/v4/futures/usdt/contract_stats?contract=XAU_USDT&interval=1h&limit=24",
        "byb_tk": "https://api.bybit.com/v5/market/tickers?category=linear&symbol=XAUUSDT",
        "byb_ls": "https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=XAUUSDT&period=1h&limit=6",
    }

    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {k: ex.submit(_get_json, u) for k, u in urls.items()}
        data = {k: f.result() for k, f in futs.items()}

    venues: list[dict[str, Any]] = []

    # 1. Binance Futures
    b24 = data.get("bin_24h")
    bprem = data.get("bin_prem")
    bpos = data.get("bin_pos")
    bposh = data.get("bin_posh") if isinstance(data.get("bin_posh"), list) else []
    if isinstance(b24, dict) and _f(b24.get("lastPrice")) > 500:
        last = _f(b24.get("lastPrice"))
        mark = _f((bprem or {}).get("markPrice"), last)
        idx = _f((bprem or {}).get("indexPrice"), last)
        funding = _f((bprem or {}).get("lastFundingRate"))
        pos_oz = _f((bpos or {}).get("openInterest"))
        pos_usd = pos_oz * last if pos_oz > 0 else (_f(bposh[-1].get("sumOpenInterestValue")) if bposh else 0.0)
        venues.append(
            {
                "id": "binance",
                "name": "Binance Futures",
                "symbol": "XAUUSDT",
                "last": round(last, 2),
                "mark": round(mark, 2),
                "index": round(idx, 2),
                "change_24h_pct": round(_f(b24.get("priceChangePercent")), 2),
                "high_24h": round(_f(b24.get("highPrice")), 2),
                "low_24h": round(_f(b24.get("lowPrice")), 2),
                "volume_24h_usd": round(_f(b24.get("quoteVolume")), 2),
                "funding_rate": funding,
                "pos_usd": round(pos_usd, 2),
                "pos_oz": round(pos_oz if pos_oz > 0 else (pos_usd / last if last else 0.0), 2),
            }
        )

    # 2. Gate.io Futures
    gtk_list = data.get("gate_tk")
    gst_list = data.get("gate_st") if isinstance(data.get("gate_st"), list) else []
    if isinstance(gtk_list, list) and gtk_list and _f(gtk_list[0].get("last")) > 500:
        gtk = gtk_list[0]
        last = _f(gtk.get("last"))
        mark = _f(gtk.get("mark_price"), last)
        idx = _f(gtk.get("index_price"), last)
        mult = _f(gtk.get("quanto_multiplier"), 0.0001)
        pos_usd = _f(gst_list[-1].get("open_interest_usd")) if gst_list else (_f(gtk.get("total_size")) * mult * last)
        venues.append(
            {
                "id": "gate",
                "name": "Gate.io Futures",
                "symbol": "XAU_USDT",
                "last": round(last, 2),
                "mark": round(mark, 2),
                "index": round(idx, 2),
                "change_24h_pct": round(_f(gtk.get("change_percentage")), 2),
                "high_24h": round(_f(gtk.get("high_24h")), 2),
                "low_24h": round(_f(gtk.get("low_24h")), 2),
                "volume_24h_usd": round(_f(gtk.get("volume_24h_quote")), 2),
                "funding_rate": _f(gtk.get("funding_rate")),
                "pos_usd": round(pos_usd, 2),
                "pos_oz": round(pos_usd / last if last else 0.0, 2),
            }
        )

    # 3. Bybit Linear
    btk_wrap = data.get("byb_tk")
    btk_list = (((btk_wrap or {}).get("result") or {}).get("list") or []) if isinstance(btk_wrap, dict) else []
    if btk_list and _f(btk_list[0].get("lastPrice")) > 500:
        btk = btk_list[0]
        last = _f(btk.get("lastPrice"))
        mark = _f(btk.get("markPrice"), last)
        idx = _f(btk.get("indexPrice"), last)
        pos_usd = _f(btk.get("openInterestValue"))
        pos_oz = _f(btk.get("openInterest"))
        venues.append(
            {
                "id": "bybit",
                "name": "Bybit Linear",
                "symbol": "XAUUSDT",
                "last": round(last, 2),
                "mark": round(mark, 2),
                "index": round(idx, 2),
                "change_24h_pct": round(_f(btk.get("price24hPcnt")) * 100.0, 2),
                "high_24h": round(_f(btk.get("highPrice24h")), 2),
                "low_24h": round(_f(btk.get("lowPrice24h")), 2),
                "volume_24h_usd": round(_f(btk.get("turnover24h")), 2),
                "funding_rate": _f(btk.get("fundingRate")),
                "pos_usd": round(pos_usd, 2),
                "pos_oz": round(pos_oz if pos_oz > 0 else (pos_usd / last if last else 0.0), 2),
            }
        )

    if not venues:
        return {}

    total_vol = sum(v["volume_24h_usd"] for v in venues)
    if total_vol > 0:
        cons_price = sum(v["last"] * v["volume_24h_usd"] for v in venues) / total_vol
        cons_chg = sum(v["change_24h_pct"] * v["volume_24h_usd"] for v in venues) / total_vol
        cons_funding = sum(v["funding_rate"] * v["volume_24h_usd"] for v in venues) / total_vol
    else:
        cons_price = sum(v["last"] for v in venues) / len(venues)
        cons_chg = sum(v["change_24h_pct"] for v in venues) / len(venues)
        cons_funding = sum(v["funding_rate"] for v in venues) / len(venues)

    total_pos_usd = sum(v["pos_usd"] for v in venues)
    total_pos_oz = sum(v["pos_oz"] for v in venues)
    high_24h = max(v["high_24h"] for v in venues if v["high_24h"] > 0)
    low_24h = min(v["low_24h"] for v in venues if v["low_24h"] > 0)

    pos_series: list[dict[str, Any]] = []
    if len(bposh) >= 2:
        for row in bposh[-12:]:
            pos_series.append({"ts": int(_f(row.get("timestamp"))), "usd": round(_f(row.get("sumOpenInterestValue")), 2)})
    elif len(gst_list) >= 2:
        for row in gst_list[-12:]:
            pos_series.append({"ts": int(_f(row.get("time")) * 1000), "usd": round(_f(row.get("open_interest_usd")), 2)})

    pos_chg_pct = 0.0
    if len(pos_series) >= 2 and pos_series[0]["usd"] > 0:
        pos_chg_pct = round(((pos_series[-1]["usd"] - pos_series[0]["usd"]) / pos_series[0]["usd"]) * 100.0, 2)

    btls = data.get("bin_tls") if isinstance(data.get("bin_tls"), list) else []
    bgls = data.get("bin_gls") if isinstance(data.get("bin_gls"), list) else []
    bybls_wrap = data.get("byb_ls")
    bybls = (((bybls_wrap or {}).get("result") or {}).get("list") or []) if isinstance(bybls_wrap, dict) else []

    whale_samples: list[float] = []
    if btls:
        wl = _f(btls[-1].get("longAccount")) * 100.0
        if 0 < wl < 100:
            whale_samples.append(wl)
    if gst_list:
        gt_lsr = _f(gst_list[-1].get("top_lsr_size"))
        if gt_lsr > 0:
            whale_samples.append((gt_lsr / (1.0 + gt_lsr)) * 100.0)
    whale_long_pct = round(sum(whale_samples) / len(whale_samples), 1) if whale_samples else 50.0
    whale_short_pct = round(100.0 - whale_long_pct, 1)
    whale_ratio = round(whale_long_pct / max(0.1, whale_short_pct), 2)

    retail_samples: list[float] = []
    if bgls:
        rl = _f(bgls[-1].get("longAccount")) * 100.0
        if 0 < rl < 100:
            retail_samples.append(rl)
    if bybls:
        bl = _f(bybls[0].get("buyRatio")) * 100.0
        if 0 < bl < 100:
            retail_samples.append(bl)
    if gst_list:
        ga_lsr = _f(gst_list[-1].get("lsr_account"))
        if ga_lsr > 0:
            retail_samples.append((ga_lsr / (1.0 + ga_lsr)) * 100.0)
    retail_long_pct = round(sum(retail_samples) / len(retail_samples), 1) if retail_samples else 50.0
    retail_short_pct = round(100.0 - retail_long_pct, 1)
    retail_ratio = round(retail_long_pct / max(0.1, retail_short_pct), 2)

    div_gap = whale_long_pct - retail_long_pct
    if div_gap >= 8:
        div_th = f"รายใหญ่ถือฝั่งซื้อนำรายย่อย +{div_gap:.1f}% (ฝั่งสถาบันมั่นใจขาขึ้นมากกว่ารายย่อย)"
    elif div_gap <= -8:
        div_th = f"รายย่อยถือฝั่งซื้อนำรายใหญ่ +{abs(div_gap):.1f}% (ระวังกับดักไล่ซื้อของรายย่อย)"
    else:
        div_th = "สัดส่วนรายใหญ่และรายย่อยเคลื่อนไหวไปในทิศทางใกล้เคียงกัน"

    btak = data.get("bin_tak") if isinstance(data.get("bin_tak"), list) else []
    taker_series: list[dict[str, Any]] = []
    if btak:
        for row in btak[-12:]:
            bv = _f(row.get("buyVol"))
            sv = _f(row.get("sellVol"))
            ratio = _f(row.get("buySellRatio"), bv / sv if sv > 0 else 1.0)
            taker_series.append({"ts": int(_f(row.get("timestamp"))), "buy_vol": round(bv, 2), "sell_vol": round(sv, 2), "ratio": round(ratio, 3)})
    elif gst_list:
        for row in gst_list[-12:]:
            bv = _f(row.get("long_taker_size"))
            sv = _f(row.get("short_taker_size"))
            ratio = _f(row.get("lsr_taker"), bv / sv if sv > 0 else 1.0)
            taker_series.append({"ts": int(_f(row.get("time")) * 1000), "buy_vol": round(bv, 2), "sell_vol": round(sv, 2), "ratio": round(ratio, 3)})

    latest_ratio = taker_series[-1]["ratio"] if taker_series else 1.0
    buy_pct = round((latest_ratio / (1.0 + latest_ratio)) * 100.0, 1) if latest_ratio > 0 else 50.0
    sell_pct = round(100.0 - buy_pct, 1)
    if buy_pct >= 53:
        net_delta_th = "แรงเคาะซื้อนำ (Aggressive Buyers)"
    elif sell_pct >= 53:
        net_delta_th = "แรงเคาะขายนำ (Aggressive Sellers)"
    else:
        net_delta_th = "แรงเคาะซื้อ–ขายสมดุล"

    liq_long = round(sum(_f(row.get("long_liq_usd")) for row in gst_list), 2)
    liq_short = round(sum(_f(row.get("short_liq_usd")) for row in gst_list), 2)
    liq_total = round(liq_long + liq_short, 2)
    if liq_short > liq_long * 1.25 and liq_short > 0:
        dom_liq = "short"
    elif liq_long > liq_short * 1.25 and liq_long > 0:
        dom_liq = "long"
    else:
        dom_liq = "balanced"

    flow_regime = _diagnose_regime(cons_chg, pos_chg_pct)
    crowding = _diagnose_crowding(cons_funding, whale_long_pct, retail_long_pct)

    liq_bit = (
        f"ฝั่งขายถูกบังคับปิดเด่นกว่า (${liq_short/1000:.0f}K เทียบฝั่งซื้อ ${liq_long/1000:.0f}K)"
        if dom_liq == "short"
        else f"ฝั่งซื้อถูกบังคับปิดเด่นกว่า (${liq_long/1000:.0f}K เทียบฝั่งขาย ${liq_short/1000:.0f}K)"
        if dom_liq == "long"
        else f"ยอดบังคับปิด 24 ชม. อยู่ที่ ${liq_total/1000:.0f}K (ยังสมดุลสองฝั่ง)"
    )
    verdict_th = (
        f"ทองคำ 24/7 เคลื่อนไหวในโหมด{flow_regime['label_th']} (สัญญาคงค้างรวม ${total_pos_usd/1e6:.1f}M, เปลี่ยน {pos_chg_pct:+.2f}%) "
        f"โดย{net_delta_th} ({buy_pct:.0f}%/{sell_pct:.0f}%) และ{liq_bit} — {crowding['label_th']}"
    )

    gap_usd = round(cons_price - last_spot_close, 2) if (last_spot_close and last_spot_close > 500) else None

    result = {
        "updated_at_ict": now_ict,
        "member_safe": True,
        "venues": venues,
        "consensus": {
            "price": round(cons_price, 2),
            "change_24h_pct": round(cons_chg, 2),
            "high_24h": round(high_24h, 2),
            "low_24h": round(low_24h, 2),
            "total_volume_24h_usd": round(total_vol, 2),
            "total_pos_usd": round(total_pos_usd, 2),
            "total_pos_oz": round(total_pos_oz, 2),
            "pos_change_pct": pos_chg_pct,
            "funding_rate_8h": round(cons_funding, 6),
            "funding_annualized_pct": round(cons_funding * 3 * 365 * 100, 2),
            "gap_vs_spot_usd": gap_usd,
        },
        "pos_series": pos_series,
        "positioning": {
            "whale_long_pct": whale_long_pct,
            "whale_short_pct": whale_short_pct,
            "whale_ratio": whale_ratio,
            "retail_long_pct": retail_long_pct,
            "retail_short_pct": retail_short_pct,
            "retail_ratio": retail_ratio,
            "divergence_th": div_th,
        },
        "taker_flow": {
            "latest_ratio": round(latest_ratio, 3),
            "buy_pct": buy_pct,
            "sell_pct": sell_pct,
            "net_delta_label_th": net_delta_th,
            "series": taker_series,
        },
        "liquidations_24h": {
            "long_usd": liq_long,
            "short_usd": liq_short,
            "total_usd": liq_total,
            "dominant_side": dom_liq,
        },
        "flow_regime": flow_regime,
        "crowding": crowding,
        "verdict_th": verdict_th,
    }
    print(
        f"Gold 24/7 Order Flow ({len(venues)} venues): ${cons_price:.2f} ({cons_chg:+.2f}%) | "
        f"Pos=${total_pos_usd/1e6:.1f}M ({pos_chg_pct:+.2f}%) | Whale {whale_long_pct}% vs Retail {retail_long_pct}% | "
        f"Liq24h L=${liq_long:,.0f} S=${liq_short:,.0f}"
    )
    return result
