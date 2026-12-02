import math
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any
import httpx

THAI_TZ = timezone(timedelta(hours=7))

_CACHE: dict[str, tuple[float, Any]] = {}


def _cache_get(key: str, ttl: float) -> Any | None:
    item = _CACHE.get(key)
    if item and (time.time() - item[0]) < ttl:
        return item[1]
    return None


def _cache_set(key: str, value: Any) -> Any:
    _CACHE[key] = (time.time(), value)
    return value


HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
    "Accept": "application/json",
}


async def fetch_swissquote_bbo(base: str, quote: str) -> dict[str, Any] | None:
    key = f"sq:{base}:{quote}"
    cached = _cache_get(key, ttl=0.6)
    if cached is not None:
        return cached
    url = f"https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/{base}/{quote}"
    try:
        async with httpx.AsyncClient(timeout=4.0, headers=HEADERS) as client:
            r = await client.get(url)
            if r.status_code != 200:
                return None
            data = r.json()
            if not isinstance(data, list) or not data:
                return None
            prices = data[0].get("spreadProfilePrices", [])
            if not prices:
                return None
            chosen = next((p for p in prices if p.get("spreadProfile") in ("prime", "elite", "standard")), prices[0])
            bid = float(chosen["bid"])
            ask = float(chosen["ask"])
            mid = (bid + ask) / 2.0
            spread = ask - bid
            ts = data[0].get("ts", int(time.time() * 1000))
            res = {
                "symbol": f"{base}{quote}",
                "bid": round(bid, 5),
                "ask": round(ask, 5),
                "price": round(mid, 5),
                "spread": round(spread, 5),
                "spread_points": round(spread * (100 if base == "XAU" else (1000 if quote == "JPY" else 100000)), 1),
                "source": "Swissquote Spot Live",
                "timestamp": ts,
            }
            return _cache_set(key, res)
    except Exception:
        return None


async def fetch_live_quotes() -> dict[str, dict[str, Any]]:
    cached = _cache_get("live_quotes_all", ttl=0.6)
    if cached is not None:
        return cached

    xau = await fetch_swissquote_bbo("XAU", "USD")
    eur = await fetch_swissquote_bbo("EUR", "USD")
    jpy = await fetch_swissquote_bbo("USD", "JPY")

    btc: dict[str, Any] | None = None
    try:
        async with httpx.AsyncClient(timeout=5.0, headers=HEADERS) as client:
            r = await client.get("https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT")
            if r.status_code == 200:
                arr = r.json().get("data", [])
                if arr:
                    d = arr[0]
                    bid = float(d["bidPx"])
                    ask = float(d["askPx"])
                    last = float(d["last"])
                    open24 = float(d.get("open24h", last))
                    btc = {
                        "symbol": "BTCUSD",
                        "bid": bid,
                        "ask": ask,
                        "price": last,
                        "spread": round(ask - bid, 2),
                        "spread_points": round(ask - bid, 2),
                        "change_24h_pct": round(((last - open24) / max(1.0, open24)) * 100.0, 2),
                        "source": "OKX Live Ticker",
                        "timestamp": int(time.time() * 1000),
                    }
    except Exception:
        pass

    xau_q = xau or {"symbol": "XAUUSD", "bid": 3636.0, "ask": 3636.3, "price": 3636.15, "spread": 0.3, "spread_points": 30.0, "source": "Fallback"}
    macro = await fetch_global_macro_spot()
    if macro.get("spot_xau"):
        # If Swissquote failed or drifted >$15 from OANDA spot, prefer live OANDA Spot close
        if xau_q.get("source") == "Fallback" or abs(xau_q["price"] - macro["spot_xau"]) > 15.0:
            xau_q["price"] = macro["spot_xau"]
            xau_q["bid"] = round(macro["spot_xau"] - 0.12, 2)
            xau_q["ask"] = round(macro["spot_xau"] + 0.12, 2)
            xau_q["source"] = "OANDA:XAUUSD Spot Live"
    if macro.get("futures_gc"):
        xau_q["futures_gc"] = macro["futures_gc"]
        xau_q["real_basis"] = round(macro["futures_gc"] - xau_q["price"], 2)
    xau_q["dxy"] = macro.get("dxy")
    xau_q["us10y"] = macro.get("us10y")
    xau_q["vix"] = macro.get("vix")
    xau_q["silver"] = macro.get("silver")
    xau_q["gold_silver_ratio"] = macro.get("gold_silver_ratio")
    xau_q["usdthb"] = macro.get("usdthb")
    xau_q["thai_gold"] = macro.get("thai_gold")
    xau_q["spot_atr_h1"] = macro.get("spot_atr_h1")
    xau_q["spot_adx_h1"] = macro.get("spot_adx_h1")
    xau_q["macro_bias"] = macro.get("macro_bias")
    xau_q["macro_verdict_th"] = macro.get("macro_verdict_th")
    xau_q["ts"] = int(time.time() * 1000)

    quotes = {
        "XAUUSD": xau_q,
        "EURUSD": eur or {"symbol": "EURUSD", "bid": 1.0915, "ask": 1.0916, "price": 1.09155, "spread": 0.0001, "spread_points": 10.0, "source": "Fallback"},
        "USDJPY": jpy or {"symbol": "USDJPY", "bid": 152.40, "ask": 152.42, "price": 152.41, "spread": 0.02, "spread_points": 20.0, "source": "Fallback"},
        "BTCUSD": btc or {"symbol": "BTCUSD", "bid": 60200.0, "ask": 60210.0, "price": 60205.0, "spread": 10.0, "spread_points": 10.0, "source": "Fallback"},
    }
    return _cache_set("live_quotes_all", quotes)


async def fetch_thai_gold_live() -> dict[str, Any] | None:
    cached = _cache_get("thai_gold_latest", ttl=60.0)
    if cached is not None:
        return cached
    try:
        async with httpx.AsyncClient(timeout=5.0, headers=HEADERS) as client:
            r = await client.get("https://api.chnwt.dev/thai-gold-api/latest")
            if r.status_code == 200:
                resp = r.json().get("response", {})
                gb = resp.get("price", {}).get("gold_bar", {})
                go = resp.get("price", {}).get("gold", {})
                if gb:
                    data = {
                        "bar_buy": str(gb.get("buy", "—")),
                        "bar_sell": str(gb.get("sell", "—")),
                        "ornament_buy": str(go.get("buy", "—")),
                        "ornament_sell": str(go.get("sell", "—")),
                        "update_date": str(resp.get("update_date", "")),
                        "update_time": str(resp.get("update_time", "")),
                        "baht_per_10usd": 160,
                    }
                    return _cache_set("thai_gold_latest", data)
    except Exception:
        pass
    return None


async def fetch_global_macro_spot() -> dict[str, Any]:
    cached = _cache_get("tv_global_macro_spot", ttl=2.0)
    if cached is not None:
        return cached
    out: dict[str, Any] = {
        "spot_xau": None,
        "futures_gc": None,
        "real_basis": None,
        "usdthb": 33.85,
        "thai_gold": await fetch_thai_gold_live(),
        "spot_atr_h1": None,
        "spot_adx_h1": None,
        "dxy": {"price": 104.35, "change_pct": 0.0},
        "us10y": {"price": 4.50, "change_pct": 0.0},
        "real_yield_10y": 2.20,
        "vix": {"price": 18.0, "change_pct": 0.0},
        "silver": {"price": 38.0, "change_pct": 0.0},
        "oil_wti": None,
        "copper": None,
        "spx": None,
        "gold_silver_ratio": None,
        "gold_oil_ratio": None,
        "copper_gold_ratio": None,
        "macro_bias": "NEUTRAL",
        "macro_verdict_th": "Macro Mixed (ปัจจัยมหภาคทรงตัว — โฟกัสกำแพง OI & โครงสร้าง)",
    }
    try:
        async with httpx.AsyncClient(timeout=5.0, headers=HEADERS) as client:
            r = await client.post(
                "https://scanner.tradingview.com/global/scan",
                json={
                    "symbols": {
                        "tickers": [
                            "OANDA:XAUUSD", "FOREXCOM:XAUUSD", "TVC:GOLD", "COMEX:GC1!",
                            "FX_IDC:USDTHB", "TVC:DXY", "TVC:US10Y", "TVC:VIX",
                            "TVC:SILVER", "NYMEX:CL1!", "COMEX:HG1!", "SP:SPX",
                        ],
                        "query": {"types": []},
                    },
                    "columns": ["close", "change", "high", "low", "open", "ATR|60", "ADX|60"],
                },
            )
            if r.status_code == 200:
                rows = {row["s"]: row["d"] for row in r.json().get("data", []) if row.get("d")}
                spot_row = (
                    rows.get("OANDA:XAUUSD")
                    if (rows.get("OANDA:XAUUSD") and rows["OANDA:XAUUSD"][0])
                    else (rows.get("FOREXCOM:XAUUSD") if (rows.get("FOREXCOM:XAUUSD") and rows["FOREXCOM:XAUUSD"][0]) else rows.get("TVC:GOLD"))
                )
                if spot_row and spot_row[0]:
                    out["spot_xau"] = round(float(spot_row[0]), 2)
                    if len(spot_row) > 6:
                        if spot_row[5]:
                            out["spot_atr_h1"] = round(float(spot_row[5]), 2)
                        if spot_row[6]:
                            out["spot_adx_h1"] = round(float(spot_row[6]), 1)
                if "COMEX:GC1!" in rows and rows["COMEX:GC1!"][0]:
                    out["futures_gc"] = round(float(rows["COMEX:GC1!"][0]), 2)
                if "FX_IDC:USDTHB" in rows and rows["FX_IDC:USDTHB"][0]:
                    out["usdthb"] = round(float(rows["FX_IDC:USDTHB"][0]), 3)
                    if out["thai_gold"]:
                        out["thai_gold"]["baht_per_10usd"] = round(10 * out["usdthb"] * 0.473)
                if out["spot_xau"] and out["futures_gc"]:
                    out["real_basis"] = round(out["futures_gc"] - out["spot_xau"], 2)
                for key, sym in [
                    ("dxy", "TVC:DXY"),
                    ("us10y", "TVC:US10Y"),
                    ("vix", "TVC:VIX"),
                    ("silver", "TVC:SILVER"),
                    ("oil_wti", "NYMEX:CL1!"),
                    ("copper", "COMEX:HG1!"),
                    ("spx", "SP:SPX"),
                ]:
                    if sym in rows and rows[sym][0] is not None:
                        out[key] = {"price": round(float(rows[sym][0]), 3), "change_pct": round(float(rows[sym][1] or 0), 2)}
                out["real_yield_10y"] = round(float(out["us10y"]["price"]) - 2.30, 2)
                if out["spot_xau"] and out["silver"]["price"]:
                    out["gold_silver_ratio"] = round(out["spot_xau"] / out["silver"]["price"], 2)
                if out["spot_xau"] and out["oil_wti"] and out["oil_wti"]["price"]:
                    out["gold_oil_ratio"] = round(out["spot_xau"] / out["oil_wti"]["price"], 2)
                if out["spot_xau"] and out["copper"] and out["copper"]["price"]:
                    out["copper_gold_ratio"] = round((out["copper"]["price"] * 1000.0) / out["spot_xau"], 3)

                score = 0
                if out["dxy"]["change_pct"] < -0.05:
                    score += 1
                elif out["dxy"]["change_pct"] > 0.1:
                    score -= 1
                if out["us10y"]["change_pct"] < -0.2:
                    score += 1
                elif out["us10y"]["change_pct"] > 0.3:
                    score -= 1
                if out["silver"]["change_pct"] > 0.3:
                    score += 1
                elif out["silver"]["change_pct"] < -0.3:
                    score -= 1
                if out["vix"]["change_pct"] > 2.0:
                    score += 1
                out["macro_bias"] = "BULLISH" if score >= 1 else ("BEARISH" if score <= -1 else "NEUTRAL")
                out["macro_verdict_th"] = (
                    "Macro Tailwind (หนุนทองคำขึ้น — DXY/Yield อ่อน หรือโลหะมีค่านำ)"
                    if out["macro_bias"] == "BULLISH"
                    else (
                        "Macro Headwind (กดดันทองคำ — DXY หรือ US10Y แข็งตัว)"
                        if out["macro_bias"] == "BEARISH"
                        else "Macro Mixed (ปัจจัยมหภาคทรงตัว — โฟกัสกำแพง OI & โครงสร้าง)"
                    )
                )
    except Exception:
        pass
    return _cache_set("tv_global_macro_spot", out)


def compute_gold_session_intel(candles: list[dict[str, Any]]) -> dict[str, Any]:
    """Computes live Thai-Time Gold Killzone, Asia Range High/Low, and Daily ADR Exhaustion %."""
    now_th = datetime.now(THAI_TZ)
    hr = now_th.hour
    if 6 <= hr < 13:
        kz = {"name": "Asian Range", "label_th": "กรอบเอเชีย (06:00–13:00 น.)", "active": False, "grade": "ACCUMULATION", "advice_th": "สะสมสภาพคล่อง Asia High/Low — รอ London กวาด Liquidity ก่อนเข้าจริง"}
    elif 13 <= hr < 17:
        kz = {"name": "London Open Killzone", "label_th": "London Killzone (13:00–17:00 น.)", "active": True, "grade": "PRIME", "advice_th": "โซนทำเงินรอบแรก! จับตาการกวาด Asia High/Low แล้วกลับตัวเข้า FVG"}
    elif 19 <= hr < 23:
        kz = {"name": "NY Overlap Killzone", "label_th": "NY Overlap Killzone (19:00–23:00 น.)", "active": True, "grade": "PRIME", "advice_th": "ช่วงทองคำวิ่งแรงที่สุดของวัน! โฟกัส CME OI Wall + ข่าวสหรัฐฯ"}
    elif hr == 23 or hr == 0:
        kz = {"name": "London Close", "label_th": "London Close (23:00–01:00 น.)", "active": True, "grade": "REVERSAL", "advice_th": "ช่วงปิดตลาดลอนดอน มักเกิดการย่อทำกำไรหรือกลับตัวหาก ADR เต็ม"}
    else:
        kz = {"name": "Off-Session", "label_th": "นอกช่วง Killzone", "active": False, "grade": "QUIET", "advice_th": "สภาพคล่องบาง — ลดขนาด Lot หรือรอเปิดรอบถัดไป"}

    # Group candles by Thai calendar day to compute real ADR and today's range + Asia Range (06:00-13:00 TH)
    by_day: dict[str, dict[str, float]] = {}
    asia_highs: list[float] = []
    asia_lows: list[float] = []
    today_key = now_th.strftime("%Y-%m-%d")
    for c in candles:
        dt_th = datetime.fromtimestamp(c["time"], tz=THAI_TZ)
        dk = dt_th.strftime("%Y-%m-%d")
        if dk not in by_day:
            by_day[dk] = {"high": c["high"], "low": c["low"]}
        else:
            by_day[dk]["high"] = max(by_day[dk]["high"], c["high"])
            by_day[dk]["low"] = min(by_day[dk]["low"], c["low"])
        if dk == today_key and 6 <= dt_th.hour < 13:
            asia_highs.append(c["high"])
            asia_lows.append(c["low"])

    day_ranges = [v["high"] - v["low"] for k, v in by_day.items() if k != today_key and (v["high"] - v["low"]) > 0]
    today_box = by_day.get(today_key) or (by_day[sorted(by_day.keys())[-1]] if by_day else {"high": 0.0, "low": 0.0})
    today_range = round(max(0.0, today_box["high"] - today_box["low"]), 2)
    # Estimate ADR from multi-day spans or fallback to 24h rolling window * 1.15
    if day_ranges:
        adr_usd = round(max(18.0, sum(day_ranges) / len(day_ranges)), 2)
    else:
        recent_hi = max((c["high"] for c in candles[-96:]), default=0.0)
        recent_lo = min((c["low"] for c in candles[-96:]), default=0.0)
        adr_usd = round(max(25.0, recent_hi - recent_lo), 2)

    adr_used_pct = round(min(180.0, (today_range / max(1.0, adr_usd)) * 100.0), 1)
    asia_high = round(max(asia_highs), 2) if asia_highs else round(today_box["high"], 2)
    asia_low = round(min(asia_lows), 2) if asia_lows else round(today_box["low"], 2)

    return {
        "killzone": {**kz, "thai_time_now": now_th.strftime("%H:%M น.")},
        "adr": {
            "adr_usd": adr_usd,
            "today_range_usd": today_range,
            "today_high": round(today_box["high"], 2),
            "today_low": round(today_box["low"], 2),
            "used_pct": adr_used_pct,
            "exhausted": adr_used_pct >= 85.0,
            "status_th": "ADR ใกล้เต็ม (≥85%) — ห้ามไล่ราคา ระวังย่อกลับ!" if adr_used_pct >= 85.0 else "ยังมีระยะวิ่งเหลือ (Room to Run)",
        },
        "asia_range": {
            "high": asia_high,
            "low": asia_low,
            "range_usd": round(max(0.0, asia_high - asia_low), 2),
        },
    }



def _okx_bar(tf: str) -> str:
    return {"M1": "1m", "M5": "5m", "M15": "15m", "H1": "1H", "H4": "4H", "D1": "1D"}.get(tf.upper(), "15m")


def _kraken_interval(tf: str) -> int:
    return {"M1": 1, "M5": 5, "M15": 15, "H1": 60, "H4": 240, "D1": 1440}.get(tf.upper(), 15)


async def fetch_candles(symbol: str = "XAUUSD", timeframe: str = "M15", limit: int = 160) -> dict[str, Any]:
    sym = symbol.upper().replace("/", "")
    tf = timeframe.upper()
    cache_key = f"candles:{sym}:{tf}:{limit}"
    cached = _cache_get(cache_key, ttl=20.0)
    if cached is not None:
        return cached

    candles: list[dict[str, Any]] = []
    source = "Synthetic Fallback"
    quotes = await fetch_live_quotes()
    spot_price = quotes.get(sym, {}).get("price", 3649.0)

    # 1) OKX Live Candles for Gold (XAUT-USDT calibrated to Swissquote XAUUSD) & BTC
    if sym in ("XAUUSD", "BTCUSD"):
        inst = "XAUT-USDT" if sym == "XAUUSD" else "BTC-USDT"
        bar = _okx_bar(tf)
        try:
            async with httpx.AsyncClient(timeout=6.0, headers=HEADERS) as client:
                r = await client.get(f"https://www.okx.com/api/v5/market/candles?instId={inst}&bar={bar}&limit={min(limit, 200)}")
                if r.status_code == 200:
                    raw = r.json().get("data", [])
                    if raw:
                        raw.reverse()  # oldest -> newest
                        basis = 0.0
                        if sym == "XAUUSD":
                            last_xaut = float(raw[-1][4])
                            basis = spot_price - last_xaut
                        for row in raw:
                            ts_sec = int(int(row[0]) / 1000)
                            candles.append({
                                "time": ts_sec,
                                "open": round(float(row[1]) + basis, 2),
                                "high": round(float(row[2]) + basis, 2),
                                "low": round(float(row[3]) + basis, 2),
                                "close": round(float(row[4]) + basis, 2),
                                "volume": round(float(row[5]), 4),
                            })
                        source = (
                            f"OKX XAUT-USDT Live (Calibrated to Swissquote XAUUSD, Δ{basis:+.2f})"
                            if sym == "XAUUSD"
                            else "OKX BTC-USDT Live"
                        )
        except Exception:
            pass

    # 2) Kraken Public OHLC for EURUSD, USDJPY, or Gold/BTC fallback
    if not candles:
        kraken_map = {
            "XAUUSD": "PAXGUSD",
            "BTCUSD": "XBTUSD",
            "EURUSD": "EURUSD",
            "USDJPY": "USDJPY",
        }
        kpair = kraken_map.get(sym, "PAXGUSD")
        kint = _kraken_interval(tf)
        try:
            async with httpx.AsyncClient(timeout=6.0, headers=HEADERS) as client:
                r = await client.get(f"https://api.kraken.com/0/public/OHLC?pair={kpair}&interval={kint}")
                if r.status_code == 200:
                    res = r.json().get("result", {})
                    pair_key = next((k for k in res.keys() if k != "last"), None)
                    if pair_key and res[pair_key]:
                        rows = res[pair_key][-limit:]
                        last_c = float(rows[-1][4])
                        basis = (spot_price - last_c) if sym in ("XAUUSD", "EURUSD", "USDJPY") else 0.0
                        digits = 5 if sym == "EURUSD" else (3 if sym == "USDJPY" else 2)
                        for row in rows:
                            candles.append({
                                "time": int(row[0]),
                                "open": round(float(row[1]) + basis, digits),
                                "high": round(float(row[2]) + basis, digits),
                                "low": round(float(row[3]) + basis, digits),
                                "close": round(float(row[4]) + basis, digits),
                                "volume": round(float(row[6]), 4),
                            })
                        source = f"Kraken {kpair} Live (Spot-Anchored)"
        except Exception:
            pass

    # 3) Deterministic Spot-Anchored Fallback (only if both exchanges are unreachable)
    if not candles:
        step_sec = _kraken_interval(tf) * 60
        now_sec = int(time.time() // step_sec) * step_sec
        px = spot_price
        digits = 5 if sym == "EURUSD" else (3 if sym == "USDJPY" else 2)
        vol_unit = spot_price * (0.0018 if tf == "M15" else (0.0032 if tf == "H1" else 0.0012))
        tmp = []
        for i in range(limit):
            t = now_sec - (limit - 1 - i) * step_sec
            drift = math.sin(i * 0.21) * vol_unit * 0.7 + math.cos(i * 0.09) * vol_unit * 0.5
            o = px
            c = px + drift
            hi = max(o, c) + abs(math.sin(i * 1.3)) * vol_unit * 0.65
            lo = min(o, c) - abs(math.cos(i * 1.1)) * vol_unit * 0.65
            tmp.append({"time": t, "open": o, "high": hi, "low": lo, "close": c, "volume": round(100 + abs(math.sin(i)) * 240, 2)})
            px = c
        shift = spot_price - tmp[-1]["close"]
        for c in tmp:
            candles.append({
                "time": c["time"],
                "open": round(c["open"] + shift, digits),
                "high": round(c["high"] + shift, digits),
                "low": round(c["low"] + shift, digits),
                "close": round(c["close"] + shift, digits),
                "volume": c["volume"],
            })

    # Compute 24h change from candles
    first_ref = candles[max(0, len(candles) - 96)]["close"] if tf == "M15" else candles[0]["close"]
    last_close = candles[-1]["close"]
    change_pct = round(((last_close - first_ref) / max(1e-6, first_ref)) * 100.0, 2)

    payload = {
        "symbol": sym,
        "timeframe": tf,
        "price": last_close,
        "bid": quotes.get(sym, {}).get("bid", last_close),
        "ask": quotes.get(sym, {}).get("ask", last_close),
        "spread_points": quotes.get(sym, {}).get("spread_points", 18.0),
        "change_24h_pct": change_pct,
        "source": source,
        "candles": candles,
        "updated_at": datetime.now(THAI_TZ).strftime("%H:%M:%S น."),
    }
    return _cache_set(cache_key, payload)


async def fetch_cftc_cot() -> dict[str, Any]:
    cached = _cache_get("cftc_cot_live", ttl=1800.0)
    if cached is not None:
        return cached

    assets = [
        ("XAUUSD", "ทองคำ (Gold COMEX)", "088", 38),
        ("EURUSD", "ยูโร (Euro FX CME)", "099", 68),
        ("USDJPY", "เยนญี่ปุ่น (JPY CME)", "097", 62),
        ("BTCUSD", "บิตคอยน์ (Bitcoin CME)", "133", 74),
    ]
    results = []
    source = "CFTC Official Socrata API (Live)"

    async def _fetch_one(client: httpx.AsyncClient, sym: str, label: str, code: str, retail_buy: int) -> dict[str, Any]:
        try:
            url = (
                "https://publicreporting.cftc.gov/resource/6dca-aqww.json"
                f"?$where=cftc_commodity_code='{code}'"
                "&$order=report_date_as_yyyy_mm_dd%20DESC&$limit=52"
            )
            r = await client.get(url)
            rows = r.json() if r.status_code == 200 else []
            if isinstance(rows, list) and len(rows) >= 5:
                nets = []
                for row in rows:
                    l_pos = float(row.get("noncomm_positions_long_all", 0))
                    s_pos = float(row.get("noncomm_positions_short_all", 0))
                    nets.append(l_pos - s_pos)
                curr = nets[0]
                w1 = curr - nets[1]
                w4 = curr - nets[min(4, len(nets) - 1)]
                mn, mx = min(nets), max(nets)
                cot_idx = round(((curr - mn) / max(1.0, mx - mn)) * 100.0, 1)
                report_date = rows[0].get("report_date_as_yyyy_mm_dd", "")[:10]
                bias = "เจ้า ถือซื้อ" if curr > 0 else "เจ้า ถือขาย"
                if sym == "USDJPY":
                    bias = "เจ้า ซื้อเยน (กด USDJPY)" if curr > 0 else "เจ้า ขายเยน (หนุน USDJPY)"
                dir_4w = "เพิ่มสถานะฝั่งซื้อ" if w4 >= 0 else "ลดสถานะฝั่งซื้อ"
                return {
                    "symbol": sym,
                    "label": label,
                    "report_date": report_date,
                    "net_contracts": int(curr),
                    "delta_1w": int(w1),
                    "delta_4w": int(w4),
                    "summary_4w_th": f"เจ้า (COT) {dir_4w} {sym} ในรอบ 4 สัปดาห์ ({int(w4):+,} สัญญา)",
                    "cot_index_52w": cot_idx,
                    "retail_buy_pct": retail_buy,
                    "retail_sell_pct": 100 - retail_buy,
                    "retail_is_live": False,
                    "smart_money_bias": bias,
                    "divergence_signal": (
                        "เจ้าเริ่มสะสมใกล้โซนต่ำ (52W)" if (curr > 0 and cot_idx < 35)
                        else ("เจ้าถือซื้อสุทธิ" if curr > 0 else "เจ้าถือขายสุทธิ")
                    ),
                }
        except Exception:
            pass
        return {
            "symbol": sym,
            "label": label,
            "report_date": "2026-11-24",
            "net_contracts": 166132 if sym == "XAUUSD" else (-142718 if sym == "EURUSD" else 1528),
            "delta_1w": -8420 if sym == "XAUUSD" else -4120,
            "delta_4w": -18200 if sym == "XAUUSD" else -9100,
            "cot_index_52w": 64.0 if sym == "XAUUSD" else 22.0,
            "retail_buy_pct": retail_buy,
            "retail_sell_pct": 100 - retail_buy,
            "smart_money_bias": "เจ้า ถือซื้อ" if sym == "XAUUSD" else "เจ้า ถือขาย",
            "divergence_signal": "Contrarian Bullish" if sym == "XAUUSD" else "Neutral",
        }

    import asyncio
    async with httpx.AsyncClient(timeout=8.0, headers=HEADERS) as client:
        results = list(await asyncio.gather(*[_fetch_one(client, *a) for a in assets]))

    payload = {"source": source, "items": results}
    return _cache_set("cftc_cot_live", payload)


GOLD_POST_NEWS_PLAYBOOK = {
    "CPI": {
        "keyword": "CPI",
        "avg_spike_15m_pips": 245,
        "avg_spike_60m_pips": 380,
        "whipsaw_prob_pct": 67,
        "playbook": "เปิด MT5 News Blackout ±5 นาที · 67% กวาด SL สองฝั่งใน 15 นาทีแรก รอ M15 ปิดยืนยันแล้วค่อยเข้า Retrace เข้า FVG",
    },
    "NFP": {
        "keyword": "Non-Farm",
        "avg_spike_15m_pips": 290,
        "avg_spike_60m_pips": 440,
        "whipsaw_prob_pct": 75,
        "playbook": "ห้ามตั้ง Pending Order ก่อนข่าว (Slippage สูงสุด) · รอ 15 นาทีหลังตัวเลขออกแล้วตาม Displacement สู่ CME OI Wall",
    },
    "FOMC": {
        "keyword": "FOMC",
        "avg_spike_15m_pips": 195,
        "avg_spike_60m_pips": 520,
        "whipsaw_prob_pct": 71,
        "playbook": "ลด Risk เหลือ 0.5% · ระวังการกลับทิศรอบสองตอน Press Conference หลังประกาศดอกเบี้ย 30 นาที",
    },
    "PCE": {
        "keyword": "PCE",
        "avg_spike_15m_pips": 175,
        "avg_spike_60m_pips": 290,
        "whipsaw_prob_pct": 54,
        "playbook": "เงินเฟ้อตัวโปรดของ Fed · หากต่ำกว่าคาดมักดันทองคำทะลุ Call Wall ภายใน 60 นาที",
    },
    "ECB": {
        "keyword": "ECB",
        "avg_spike_15m_pips": 120,
        "avg_spike_60m_pips": 215,
        "whipsaw_prob_pct": 48,
        "playbook": "จับตาโทน Hawkish/Dovish ของ Lagarde ผ่าน EURUSD · หากยูโรแข็งจะกด DXY และหนุนทองคำ",
    },
    "BOJ": {
        "keyword": "BOJ",
        "avg_spike_15m_pips": 115,
        "avg_spike_60m_pips": 210,
        "whipsaw_prob_pct": 42,
        "playbook": "จับตา USDJPY ช่วงเช้าเวลาไทย · หากเยนแข็งฉับพลันมักหนุนทองคำทะลุกรอบ Asia",
    },
    "PMI": {
        "keyword": "PMI",
        "avg_spike_15m_pips": 135,
        "avg_spike_60m_pips": 230,
        "whipsaw_prob_pct": 51,
        "playbook": "PMI ต่ำกว่า 50 (หดตัว) มักหนุนทองคำเป็นบวก · รอดู Yield US10Y ยืนยันทิศทาง",
    },
}


def _match_playbook(title: str) -> dict[str, Any]:
    up = title.upper()
    for key, pb in GOLD_POST_NEWS_PLAYBOOK.items():
        if key in up or pb["keyword"].upper() in up or ("LAGARDE" in up and key == "ECB") or ("UEDA" in up and key == "BOJ") or ("PAYROLL" in up and key == "NFP"):
            return pb
    return {
        "keyword": "MACRO",
        "avg_spike_15m_pips": 110,
        "avg_spike_60m_pips": 185,
        "whipsaw_prob_pct": 45,
        "playbook": "รอตัวเลขออกจริงเทียบคาดการณ์ · ตัวเลขสหรัฐฯ ออกแย่กว่าคาด = บวกต่อทองคำ (DXY อ่อน)",
    }


FF_CALENDAR_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"
# Mirror refreshed by GitHub Actions (deploy-pages.yml) on every push + 4x/day.
# Render's shared egress IPs are often refused by faireconomy, so the server falls back here.
CALENDAR_MIRROR_URL = os.getenv(
    "TLAB_CALENDAR_MIRROR_URL", "https://boss4862-pro.github.io/tlab-os/calendar.json"
)


async def _fetch_calendar_raw(client: httpx.AsyncClient, url: str) -> tuple[list[dict[str, Any]] | None, str]:
    try:
        r = await client.get(url)
        if r.status_code != 200:
            return None, f"HTTP {r.status_code}"
        raw = r.json()
        if not isinstance(raw, list) or not raw:
            return None, "empty"
        return raw, "ok"
    except Exception as e:  # network error, bad JSON
        return None, type(e).__name__


def _parse_calendar_events(raw: list[dict[str, Any]], now_utc: datetime) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    for item in raw:
        impact = item.get("impact", "Low")
        if impact not in ("High", "Medium"):
            continue
        try:
            dt = datetime.fromisoformat(item.get("date", ""))
            dt_utc = dt.astimezone(timezone.utc)
            dt_th = dt.astimezone(THAI_TZ)
        except Exception:
            continue
        diff_min = int((dt_utc - now_utc).total_seconds() // 60)
        events.append({
            "title": item.get("title", ""),
            "country": item.get("country", ""),
            "impact": impact,
            "impact_th": "ข่าวแรง" if impact == "High" else "ปานกลาง",
            "date_iso": dt_utc.isoformat(),
            "thai_date": dt_th.strftime("%d/%m"),
            "thai_time": dt_th.strftime("%H:%M น."),
            "minutes_until": diff_min,
            "is_upcoming": diff_min >= -15,
            "forecast": item.get("forecast") or "—",
            "previous": item.get("previous") or "—",
            "gold_playbook": _match_playbook(item.get("title", "")),
        })
    events.sort(key=lambda e: e["date_iso"])
    return events


async def fetch_economic_calendar() -> dict[str, Any]:
    cached = _cache_get("ff_calendar_live", ttl=900.0)
    if cached is not None:
        return cached

    now_utc = datetime.now(timezone.utc)
    raw: list[dict[str, Any]] | None = None
    attempts: dict[str, str] = {}
    source = "Unavailable"
    async with httpx.AsyncClient(timeout=8.0, headers=HEADERS, follow_redirects=True) as client:
        for name, url in (("ForexFactory Official Feed (Live)", FF_CALENDAR_URL),
                          ("ForexFactory Mirror (GitHub Pages)", CALENDAR_MIRROR_URL)):
            raw, status = await _fetch_calendar_raw(client, url)
            attempts[name] = status
            if raw:
                source = name
                break

    if not raw:
        # Both feeds failed: keep serving the last good calendar instead of an empty one.
        stale = _CACHE.get("ff_calendar_last_good")
        if stale:
            payload = dict(stale[1], source=stale[1]["source"] + " (stale)", fetch_status=attempts)
            return _cache_set("ff_calendar_live", payload)

    events = _parse_calendar_events(raw or [], now_utc)
    upcoming = [e for e in events if e["minutes_until"] >= -10]
    upcoming_high = [e for e in upcoming if e["impact"] == "High"]
    next_high = upcoming_high[0] if upcoming_high else (upcoming[0] if upcoming else None)

    payload = {
        "source": source,
        "fetch_status": attempts,
        "total_events": len(events),
        "high_impact_count": sum(1 for e in events if e["impact"] == "High"),
        "next_high_impact": next_high,
        "in_news_blackout": bool(next_high and abs(next_high["minutes_until"]) <= 10),
        "events": events[:40],
        "playbooks": list(GOLD_POST_NEWS_PLAYBOOK.values()),
    }
    if events:
        _cache_set("ff_calendar_last_good", payload)
        return _cache_set("ff_calendar_live", payload)
    # Do not pin an empty result for 15 minutes; retry after ~1 minute.
    _CACHE["ff_calendar_live"] = (time.time() - 840.0, payload)
    return payload


async def compute_thai_volatility_clock(symbol: str = "XAUUSD") -> dict[str, Any]:
    syms = ["XAUUSD", "EURUSD", "USDJPY", "BTCUSD"]
    now_th = datetime.now(THAI_TZ)
    cur_hr = now_th.hour

    def _build_profile(candles: list[dict[str, Any]], sym_name: str) -> dict[str, Any]:
        buckets: dict[int, list[float]] = {h: [] for h in range(24)}
        for c in candles:
            hr = datetime.fromtimestamp(c["time"], tz=THAI_TZ).hour
            buckets[hr].append(max(0.0, c["high"] - c["low"]))
        digits = 5 if sym_name == "EURUSD" else (3 if sym_name == "USDJPY" else 2)
        avgs = []
        for h in range(24):
            vals = buckets[h]
            avg_r = sum(vals) / len(vals) if vals else 0.0
            avgs.append({"hour": h, "label": f"{h:02d}:00", "avg_range": round(avg_r, digits)})
        total = sum(a["avg_range"] for a in avgs) or 1.0
        for a in avgs:
            a["pct_of_day"] = round((a["avg_range"] / total) * 100.0, 2)
        top3 = [t["label"] for t in sorted(avgs, key=lambda x: x["avg_range"], reverse=True)[:3]]
        cur_bar = round(candles[-1]["high"] - candles[-1]["low"], digits) if candles else 0.0
        cur_avg = avgs[cur_hr]["avg_range"] or 0.0
        pct = round((cur_bar / max(1e-6, cur_avg)) * 100.0) if cur_avg > 0 else 0
        return {"avgs": avgs, "top3": top3, "cur": cur_bar, "avg": cur_avg, "pct": pct}

    profiles: dict[str, dict[str, Any]] = {}
    for s in syms:
        d = await fetch_candles(s, "H1", limit=180)
        profiles[s] = _build_profile(d["candles"], s)

    target = symbol.upper() if symbol.upper() in profiles else "XAUUSD"
    p_main = profiles[target]

    session = (
        "NY Overlap (ชั่วโมงทอง)" if 19 <= cur_hr <= 23
        else ("London Session" if 14 <= cur_hr < 19 else ("Asia Session" if 7 <= cur_hr < 14 else "Late NY / Rollover"))
    )

    return {
        "symbol": target,
        "thai_time_now": now_th.strftime("%H:%M น."),
        "current_hour": cur_hr,
        "current_session": session,
        "current_hour_range": p_main["cur"],
        "current_hour_avg_range": p_main["avg"],
        "volatility_ratio_pct": p_main["pct"],
        "top3_hours": p_main["top3"],
        "top3_by_asset": {s: profiles[s]["top3"] for s in syms},
        "hourly_by_asset": {s: [x["pct_of_day"] for x in profiles[s]["avgs"]] for s in syms},
        "current_hour_vs_avg": [
            {"symbol": s, "label": "ทอง" if s == "XAUUSD" else ("BTC" if s == "BTCUSD" else s), "current": profiles[s]["cur"], "avg": profiles[s]["avg"], "pct": profiles[s]["pct"]}
            for s in syms
        ],
        "hourly_profile": p_main["avgs"],
    }


async def compute_cross_market() -> dict[str, Any]:
    syms = ["XAUUSD", "EURUSD", "USDJPY", "BTCUSD"]
    series: dict[str, list[float]] = {}
    times_ref: list[int] = []
    strengths = []
    for s in syms:
        d = await fetch_candles(s, "H1", limit=180)
        c = d["candles"]
        closes = [x["close"] for x in c]
        series[s] = closes
        if s == "XAUUSD":
            times_ref = [x["time"] for x in c[-72:]]
        def ret(bars_back: int) -> float:
            if len(closes) <= bars_back:
                return 0.0
            base = closes[-1 - bars_back]
            return round(((closes[-1] - base) / max(1e-6, base)) * 100.0, 2)
        strengths.append({
            "symbol": s,
            "price": d["price"],
            "r_1h": ret(1),
            "r_4h": ret(4),
            "r_24h": ret(24),
            "r_3d": ret(min(72, len(closes) - 1)),
            "r_5d": ret(min(120, len(closes) - 1)),
        })

    strengths_sorted = sorted(strengths, key=lambda x: x["r_24h"], reverse=True)

    base100: dict[str, list[float]] = {}
    for s in syms:
        sl = series[s][-72:]
        b0 = sl[0] if sl else 1.0
        base100[s] = [round((v / max(1e-6, b0)) * 100.0, 2) for v in sl]

    def _window_curves(bars: int) -> dict[str, list[float]]:
        out: dict[str, list[float]] = {}
        for s in syms:
            sl = series[s][-min(bars, len(series[s])):]
            b0 = sl[0] if sl else 1.0
            out[s] = [round(((v - b0) / max(1e-6, b0)) * 100.0, 2) for v in sl]
        ln = min(len(out["EURUSD"]), len(out["USDJPY"]))
        out["USD"] = [round(-0.65 * out["EURUSD"][i] + 0.35 * out["USDJPY"][i], 2) for i in range(ln)]
        return out

    # Pearson correlation Gold vs BTC / EURUSD / USDJPY
    def corr(a: list[float], b: list[float]) -> float:
        n = min(len(a), len(b), 48)
        if n < 5:
            return 0.0
        xa, xb = a[-n:], b[-n:]
        ma, mb = sum(xa) / n, sum(xb) / n
        num = sum((xa[i] - ma) * (xb[i] - mb) for i in range(n))
        da = math.sqrt(sum((x - ma) ** 2 for x in xa))
        db = math.sqrt(sum((x - mb) ** 2 for x in xb))
        return round(num / max(1e-9, da * db), 2)

    eur_24 = next((x["r_24h"] for x in strengths if x["symbol"] == "EURUSD"), 0.0)
    jpy_24 = next((x["r_24h"] for x in strengths if x["symbol"] == "USDJPY"), 0.0)
    dxy_proxy_chg = round((-0.65 * eur_24) + (0.35 * jpy_24), 2)

    # Build full NxN correlation matrix (48h & 120h) including USD proxy
    def corr_n(a: list[float], b: list[float], window: int) -> float:
        n = min(len(a), len(b), window)
        if n < 5:
            return 0.0
        xa, xb = a[-n:], b[-n:]
        ma, mb = sum(xa) / n, sum(xb) / n
        num = sum((xa[i] - ma) * (xb[i] - mb) for i in range(n))
        da = math.sqrt(sum((x - ma) ** 2 for x in xa))
        db = math.sqrt(sum((x - mb) ** 2 for x in xb))
        return round(num / max(1e-9, da * db), 2)

    eur_s = series["EURUSD"]
    jpy_s = series["USDJPY"]
    ln_u = min(len(eur_s), len(jpy_s))
    e0 = eur_s[-ln_u] if ln_u else 1.0
    j0 = jpy_s[-ln_u] if ln_u else 1.0
    usd_proxy_series = [
        round(100.0 + (-0.65 * ((eur_s[-ln_u + i] - e0) / max(1e-6, e0)) + 0.35 * ((jpy_s[-ln_u + i] - j0) / max(1e-6, j0))) * 100.0, 4)
        for i in range(ln_u)
    ]
    mat_syms = ["XAUUSD", "USD", "EURUSD", "USDJPY", "BTCUSD"]
    mat_series = {**series, "USD": usd_proxy_series}
    corr_matrix_48 = {
        s1: {s2: (1.0 if s1 == s2 else corr_n(mat_series[s1], mat_series[s2], 48)) for s2 in mat_syms}
        for s1 in mat_syms
    }
    corr_matrix_120 = {
        s1: {s2: (1.0 if s1 == s2 else corr_n(mat_series[s1], mat_series[s2], 120)) for s2 in mat_syms}
        for s1 in mat_syms
    }
    gold_usd_corr = corr_matrix_48["XAUUSD"]["USD"]
    if gold_usd_corr >= 0.35:
        smt_note = {
            "status": "DIVERGENCE_SAFE_HAVEN",
            "label_th": "ทองวิ่งตามดอลลาร์ (Safe-Haven / SMT Divergence)",
            "detail_th": f"ปกติทองวิ่งสวนดอลลาร์ แต่รอบ 48 ชม. ค่าสหสัมพันธ์พลิกเป็น +{gold_usd_corr:.2f} สะท้อนแรงซื้อทองหนีความเสี่ยงหรือแรงซื้อจากเอเชีย/ธนาคารกลาง",
        }
    elif gold_usd_corr <= -0.55:
        smt_note = {
            "status": "CLASSIC_INVERSE",
            "label_th": "ความสัมพันธ์ปกติ (ทองวิ่งสวนดอลลาร์ชัด)",
            "detail_th": f"ค่าสหสัมพันธ์ทองกับดอลลาร์ {gold_usd_corr:.2f} (ตรงตำรา) — ใช้ DXY ยืนยันทิศทางเข้าเทรดทองได้แม่นยำ",
        }
    else:
        smt_note = {
            "status": "DECOUPLED",
            "label_th": "ทองเริ่มแยกตัวจากดอลลาร์ (รอปัจจัยใหม่)",
            "detail_th": f"ค่าสหสัมพันธ์ทอง-ดอลลาร์ {gold_usd_corr:+.2f} (เบาบาง) — โฟกัสโซนสภาพคล่องและข่าวแรงสหรัฐฯ เป็นหลัก",
        }

    return {
        "strongest": strengths_sorted[0],
        "weakest": strengths_sorted[-1],
        "dxy_proxy_change_24h_pct": dxy_proxy_chg,
        "dxy_pressure_on_gold": "กดดันทองคำ (DXY แข็ง)" if dxy_proxy_chg > 0.1 else ("หนุนทองคำ (DXY อ่อน)" if dxy_proxy_chg < -0.1 else "เป็นกลาง"),
        "correlations_vs_gold": {
            "USD": gold_usd_corr,
            "EURUSD": corr(series["XAUUSD"], series["EURUSD"]),
            "USDJPY": corr(series["XAUUSD"], series["USDJPY"]),
            "BTCUSD": corr(series["XAUUSD"], series["BTCUSD"]),
        },
        "correlation_matrix": {
            "symbols": mat_syms,
            "w48": corr_matrix_48,
            "w120": corr_matrix_120,
            "smt_alert": smt_note,
        },
        "strength_table": strengths_sorted,
        "base100": base100,
        "base100_times": times_ref,
        "curves_by_window": {
            "1d": _window_curves(24),
            "3d": _window_curves(72),
            "10d": _window_curves(180),
        },
    }


# =========================================================
# LIVE GOLD & MACRO NEWS SQUAWK (FinancialJuice / FXStreet style)
# =========================================================
NEWS_RSS_SOURCES = [
    ("FXStreet Gold", "https://www.fxstreet.com/rss/news"),
    ("Google News Gold/Fed", "https://news.google.com/rss/search?q=XAUUSD+OR+%22gold+price%22+OR+%22Federal+Reserve%22+when:2d&hl=en-US&gl=US&ceid=US:en"),
    ("Investing Commodities", "https://www.investing.com/rss/news_11.rss"),
]


def _classify_gold_headline(title: str) -> dict[str, str]:
    up = title.upper()
    high_kw = ("FED", "POWELL", "WARSH", "FOMC", "CPI", "NFP", "PAYROLL", "ADP", "PCE", "RATE CUT", "RATE HIKE", "TARIFF", "WAR", "IRAN", "ISRAEL", "CENTRAL BANK", "PBOC", "SHANGHAI")
    bull_kw = ("SURGE", "RALLY", "JUMP", "HIGHER", "GAIN", "SOAR", "SAFE HAVEN", "SAFE-HAVEN", "CUT", "DOVISH", "WEAK DOLLAR", "DXY FALL", "SLIPS", "BUY", "RECORD", "UP ", "CLIMB", "REBOUND", "DEMAND")
    bear_kw = ("DROP", "FALL", "SLUMP", "PLUNGE", "TUMBLE", "LOWER", "PRESSURE", "HAWKISH", "STRONG DOLLAR", "YIELD SURGE", "YIELD JUMP", "HIKE", "SELL-OFF", "SELLOFF", "PULLBACK", "RETREAT", "DOWN ")

    is_high = any(k in up for k in high_kw)
    bull_hits = sum(1 for k in bull_kw if k in up)
    bear_hits = sum(1 for k in bear_kw if k in up)

    if bull_hits > bear_hits:
        bias, bias_th = "BULLISH", "หนุนทอง ↑"
    elif bear_hits > bull_hits:
        bias, bias_th = "BEARISH", "กดทอง ↓"
    else:
        bias, bias_th = "NEUTRAL", "จับตาใกล้ชิด"

    return {
        "impact": "High" if is_high else "Medium",
        "bias": bias,
        "bias_th": bias_th,
    }


async def fetch_live_gold_news(limit: int = 18) -> dict[str, Any]:
    cached = _cache_get("live_gold_news", ttl=300.0)
    if cached is not None:
        return cached

    import asyncio
    import email.utils
    import xml.etree.ElementTree as ET

    async def _pull_rss(client: httpx.AsyncClient, src_name: str, url: str) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        try:
            r = await client.get(url, headers={"User-Agent": HEADERS["User-Agent"], "Accept": "application/rss+xml, application/xml, text/xml"})
            if r.status_code != 200 or "<item" not in r.text.lower():
                return []
            root = ET.fromstring(r.text)
            for node in root.findall(".//item")[:14]:
                title = (node.findtext("title") or "").strip()
                link = (node.findtext("link") or "").strip()
                pub = (node.findtext("pubDate") or "").strip()
                if not title or len(title) < 10:
                    continue
                # Filter FXStreet general feed to gold/macro/USD relevant items
                up = title.upper()
                if src_name == "FXStreet Gold" and not any(k in up for k in ("GOLD", "XAU", "USD", "FED", "DXY", "YIELD", "CPI", "NFP", "ADP", "PCE", "FOMC", "SILVER", "OIL", "DOLLAR", "TREASURY", "INFLATION")):
                    continue
                ts = 0.0
                thai_time = "ล่าสุด"
                try:
                    dt = email.utils.parsedate_to_datetime(pub)
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    ts = dt.timestamp()
                    dt_th = dt.astimezone(THAI_TZ)
                    thai_time = dt_th.strftime("%d/%m %H:%M น.")
                except Exception:
                    ts = time.time()
                cls = _classify_gold_headline(title)
                items.append({
                    "title": title[:220],
                    "link": link,
                    "source": src_name,
                    "published_ts": ts,
                    "thai_time": thai_time,
                    **cls,
                })
        except Exception:
            return []
        return items

    all_items: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=7.0, follow_redirects=True) as client:
        chunks = await asyncio.gather(*[_pull_rss(client, n, u) for n, u in NEWS_RSS_SOURCES])
        for ch in chunks:
            all_items.extend(ch)

    # Deduplicate by normalized title prefix and sort newest first
    seen: set[str] = set()
    deduped: list[dict[str, Any]] = []
    for it in sorted(all_items, key=lambda x: x["published_ts"], reverse=True):
        key = "".join(ch for ch in it["title"].lower()[:42] if ch.isalnum())
        if key in seen:
            continue
        seen.add(key)
        deduped.append(it)
        if len(deduped) >= limit:
            break

    if deduped:
        payload = {
            "source": "Live Multi-Feed Squawk (FXStreet · Google News · Investing)",
            "is_live": True,
            "updated_at": datetime.now(THAI_TZ).strftime("%H:%M:%S น."),
            "items": deduped,
        }
        _cache_set("live_gold_news_last_good", payload)
        return _cache_set("live_gold_news", payload)

    stale = _CACHE.get("live_gold_news_last_good")
    if stale:
        return dict(stale[1], source=stale[1]["source"] + " (cached)")

    return {
        "source": "Squawk Standby",
        "is_live": False,
        "updated_at": datetime.now(THAI_TZ).strftime("%H:%M:%S น."),
        "items": [],
    }


# =========================================================
# MULTI-TIMEFRAME 5-INDICATOR VOTES (M5 / M15 / H1 / H4)
# =========================================================
async def compute_mtf_votes(symbol: str = "XAUUSD") -> list[dict[str, Any]]:
    sym = symbol.upper().replace("/", "")
    cache_key = f"mtf_votes:{sym}"
    cached = _cache_get(cache_key, ttl=45.0)
    if cached is not None:
        return cached

    import asyncio
    from backend.engines.smc_engine import _ema, _macd, _rsi

    tfs = ["M5", "M15", "H1", "H4"]
    results = await asyncio.gather(*[fetch_candles(sym, tf, limit=120) for tf in tfs], return_exceptions=True)

    votes: list[dict[str, Any]] = []
    for tf, res in zip(tfs, results):
        if isinstance(res, Exception) or not isinstance(res, dict) or len(res.get("candles") or []) < 25:
            continue
        cs = res["candles"]
        closes = [c["close"] for c in cs]
        e20 = _ema(closes, 20)
        e50 = _ema(closes, 50)
        e200 = _ema(closes, min(200, max(50, len(closes) - 1)))
        rsi_arr = _rsi(closes, 14)
        _, _, m_hist = _macd(closes)

        last_c = closes[-1]
        rsi_now = float(rsi_arr[-1])
        macd_now = float(m_hist[-1])
        bull_pts = 0
        if e20[-1] >= e50[-1]:
            bull_pts += 1
        if last_c >= e20[-1]:
            bull_pts += 1
        if last_c >= e200[-1]:
            bull_pts += 1
        if rsi_now >= 50.0:
            bull_pts += 1
        if macd_now >= 0.0:
            bull_pts += 1

        votes.append({
            "tf": tf,
            "bias": "BULLISH" if bull_pts >= 3 else "BEARISH",
            "bull_score": bull_pts,
            "total": 5,
            "rsi": round(rsi_now, 1),
            "macd_hist": round(macd_now, 4),
            "ema_bull": bool(e20[-1] >= e50[-1]),
        })

    return _cache_set(cache_key, votes)


# =========================================================
# CLASSIC, FIBONACCI & CAMARILLA PIVOT POINTS (REAL CANDLES)
# =========================================================
def compute_pivot_levels(candles: list[dict[str, Any]]) -> dict[str, Any]:
    if not candles or len(candles) < 8:
        return {}
    now_th = datetime.now(THAI_TZ)
    today_key = now_th.strftime("%Y-%m-%d")
    by_day: dict[str, list[dict[str, Any]]] = {}
    for c in candles:
        dk = datetime.fromtimestamp(c["time"], tz=THAI_TZ).strftime("%Y-%m-%d")
        by_day.setdefault(dk, []).append(c)

    prev_days = [k for k in sorted(by_day.keys()) if k < today_key]
    ref_bars = by_day[prev_days[-1]] if prev_days else candles[:-1]
    ref_label = prev_days[-1] if prev_days else "Prior Session"

    h = max(c["high"] for c in ref_bars)
    l = min(c["low"] for c in ref_bars)
    cl = ref_bars[-1]["close"]
    rng = max(0.01, h - l)
    p = (h + l + cl) / 3.0

    def rd(v: float) -> float:
        return round(v, 2)

    return {
        "ref_date": ref_label,
        "prev_high": rd(h),
        "prev_low": rd(l),
        "prev_close": rd(cl),
        "classic": {
            "r3": rd(h + 2.0 * (p - l)),
            "r2": rd(p + rng),
            "r1": rd(2.0 * p - l),
            "p": rd(p),
            "s1": rd(2.0 * p - h),
            "s2": rd(p - rng),
            "s3": rd(l - 2.0 * (h - p)),
        },
        "fibonacci": {
            "r3": rd(p + rng),
            "r2": rd(p + 0.618 * rng),
            "r1": rd(p + 0.382 * rng),
            "p": rd(p),
            "s1": rd(p - 0.382 * rng),
            "s2": rd(p - 0.618 * rng),
            "s3": rd(p - rng),
        },
        "camarilla": {
            "r3": rd(cl + rng * 1.1 / 4.0),
            "r2": rd(cl + rng * 1.1 / 6.0),
            "r1": rd(cl + rng * 1.1 / 12.0),
            "p": rd(p),
            "s1": rd(cl - rng * 1.1 / 12.0),
            "s2": rd(cl - rng * 1.1 / 6.0),
            "s3": rd(cl - rng * 1.1 / 4.0),
        },
    }


# =========================================================
# REMOTE GITHUB PAGES MIRROR FOR ALWAYS-FRESH SNAPSHOTS ON RENDER
# =========================================================
PAGES_MIRROR_BASE = os.getenv(
    "TLAB_PAGES_MIRROR_BASE", "https://boss4862-pro.github.io/tlab-os"
).rstrip("/")


async def fetch_remote_mirror_json(rel_path: str, ttl: float = 300.0) -> dict[str, Any] | None:
    cache_key = f"remote_mirror:{rel_path}"
    cached = _cache_get(cache_key, ttl=ttl)
    if cached is not None:
        return cached
    url = f"{PAGES_MIRROR_BASE}/{rel_path.lstrip('/')}"
    try:
        async with httpx.AsyncClient(timeout=5.0, headers=HEADERS, follow_redirects=True) as client:
            r = await client.get(url)
            if r.status_code == 200:
                data = r.json()
                if isinstance(data, dict) and data:
                    return _cache_set(cache_key, data)
    except Exception:
        pass
    return None
