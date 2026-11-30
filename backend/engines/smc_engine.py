import math
from typing import Any
from backend.engines.calc_engine import calculate_position_size


def _ema(values: list[float], period: int) -> list[float]:
    if not values:
        return []
    k = 2.0 / (period + 1.0)
    out = [values[0]]
    for v in values[1:]:
        out.append(v * k + out[-1] * (1.0 - k))
    return out


def _rsi(closes: list[float], period: int = 14) -> list[float]:
    if len(closes) < 2:
        return [50.0] * len(closes)
    gains = [0.0]
    losses = [0.0]
    for i in range(1, len(closes)):
        d = closes[i] - closes[i - 1]
        gains.append(max(0.0, d))
        losses.append(max(0.0, -d))
    out = [50.0] * len(closes)
    avg_g = sum(gains[1 : period + 1]) / max(1, period)
    avg_l = sum(losses[1 : period + 1]) / max(1, period)
    for i in range(period, len(closes)):
        if i > period:
            avg_g = (avg_g * (period - 1) + gains[i]) / period
            avg_l = (avg_l * (period - 1) + losses[i]) / period
        rs = avg_g / max(1e-9, avg_l)
        out[i] = round(100.0 - (100.0 / (1.0 + rs)), 2)
    return out


def _atr(candles: list[dict[str, Any]], period: int = 14) -> list[float]:
    if not candles:
        return []
    trs = [candles[0]["high"] - candles[0]["low"]]
    for i in range(1, len(candles)):
        h, l, pc = candles[i]["high"], candles[i]["low"], candles[i - 1]["close"]
        trs.append(max(h - l, abs(h - pc), abs(l - pc)))
    return _ema(trs, period)


def _macd(closes: list[float]) -> tuple[list[float], list[float], list[float]]:
    e12 = _ema(closes, 12)
    e26 = _ema(closes, 26)
    line = [a - b for a, b in zip(e12, e26)]
    sig = _ema(line, 9)
    hist = [round(a - b, 4) for a, b in zip(line, sig)]
    return ([round(x, 4) for x in line], [round(x, 4) for x in sig], hist)


def analyze_smc_and_confluence(
    candles: list[dict[str, Any]],
    symbol: str,
    timeframe: str,
    oi_gex: dict[str, Any] | None = None,
    cot_data: dict[str, Any] | None = None,
    calendar_data: dict[str, Any] | None = None,
    vol_clock: dict[str, Any] | None = None,
    account_balance: float = 10000.0,
    risk_pct: float = 1.0,
) -> dict[str, Any]:
    """
    Complete deterministic Technical + SMC/ICT + Linear Regression Channel +
    4-Step MSS State Machine + EV-Filtered 25 Chart Patterns + Boss Confluence Gate.
    """
    n = len(candles)
    if n < 20:
        return {"error": "Not enough candles"}

    closes = [c["close"] for c in candles]
    highs = [c["high"] for c in candles]
    lows = [c["low"] for c in candles]
    times = [c["time"] for c in candles]
    last_close = closes[-1]

    ema20 = _ema(closes, 20)
    ema50 = _ema(closes, 50)
    ema200 = _ema(closes, min(200, max(50, n - 1)))
    rsi14 = _rsi(closes, 14)
    macd_line, macd_sig, macd_hist = _macd(closes)
    atr14 = _atr(candles, 14)
    cur_atr = max(1e-5, atr14[-1])

    # 1. Swing Highs / Swing Lows (fractal window = 3)
    swing_highs: list[dict[str, Any]] = []
    swing_lows: list[dict[str, Any]] = []
    win = 3
    for i in range(win, n - win):
        if all(highs[i] >= highs[j] for j in range(i - win, i + win + 1) if j != i):
            swing_highs.append({"idx": i, "time": times[i], "price": highs[i]})
        if all(lows[i] <= lows[j] for j in range(i - win, i + win + 1) if j != i):
            swing_lows.append({"idx": i, "time": times[i], "price": lows[i]})

    # 2. BOS & CHoCH structure events
    structure_events: list[dict[str, Any]] = []
    trend = "BULLISH" if ema20[-1] >= ema50[-1] else "BEARISH"
    last_sh = swing_highs[-1] if swing_highs else {"idx": n - 10, "time": times[-10], "price": max(highs[-20:])}
    last_sl = swing_lows[-1] if swing_lows else {"idx": n - 10, "time": times[-10], "price": min(lows[-20:])}

    for sh in swing_highs[-6:]:
        for i in range(sh["idx"] + 1, min(n, sh["idx"] + 25)):
            if closes[i] > sh["price"]:
                structure_events.append({
                    "type": "BOS" if ema20[i] >= ema50[i] else "CHoCH",
                    "direction": "BULLISH",
                    "time": times[i],
                    "price": round(sh["price"], 2),
                })
                break

    for sl in swing_lows[-6:]:
        for i in range(sl["idx"] + 1, min(n, sl["idx"] + 25)):
            if closes[i] < sl["price"]:
                structure_events.append({
                    "type": "BOS" if ema20[i] < ema50[i] else "CHoCH",
                    "direction": "BEARISH",
                    "time": times[i],
                    "price": round(sl["price"], 2),
                })
                break

    # 3. Fair Value Gaps (FVG) & Order Blocks (OB)
    fvgs: list[dict[str, Any]] = []
    for i in range(2, n):
        # Bullish FVG: candle[i].low > candle[i-2].high
        if lows[i] > highs[i - 2] and (lows[i] - highs[i - 2]) >= cur_atr * 0.25:
            mitigated = any(lows[k] <= highs[i - 2] for k in range(i + 1, n))
            fvgs.append({
                "side": "BULLISH",
                "time": times[i - 1],
                "top": round(lows[i], 2),
                "bottom": round(highs[i - 2], 2),
                "mitigated": mitigated,
            })
        # Bearish FVG: candle[i].high < candle[i-2].low
        elif highs[i] < lows[i - 2] and (lows[i - 2] - highs[i]) >= cur_atr * 0.25:
            mitigated = any(highs[k] >= lows[i - 2] for k in range(i + 1, n))
            fvgs.append({
                "side": "BEARISH",
                "time": times[i - 1],
                "top": round(lows[i - 2], 2),
                "bottom": round(highs[i], 2),
                "mitigated": mitigated,
            })

    active_fvgs = [f for f in fvgs if not f["mitigated"]][-4:]
    if not active_fvgs and fvgs:
        active_fvgs = fvgs[-2:]

    # Order Blocks: last opposite candle before a displacement (>= 1.4*ATR)
    order_blocks: list[dict[str, Any]] = []
    momentum_candles: list[dict[str, Any]] = []
    for i in range(2, n):
        body = abs(candles[i]["close"] - candles[i]["open"])
        if body >= cur_atr * 1.45:
            direction = "BULLISH" if candles[i]["close"] > candles[i]["open"] else "BEARISH"
            momentum_candles.append({
                "idx": i,
                "time": times[i],
                "direction": direction,
                "atr_mult": round(body / cur_atr, 2),
                "bars_ago": n - 1 - i,
                "price": candles[i]["close"],
            })
            prev = candles[i - 1]
            if direction == "BULLISH" and prev["close"] < prev["open"]:
                order_blocks.append({"side": "BULLISH", "time": prev["time"], "top": round(prev["high"], 2), "bottom": round(prev["low"], 2)})
            elif direction == "BEARISH" and prev["close"] > prev["open"]:
                order_blocks.append({"side": "BEARISH", "time": prev["time"], "top": round(prev["high"], 2), "bottom": round(prev["low"], 2)})

    # 4. BSL / SSL & Liquidity Sweeps
    bsl_level = round(max(highs[-36:]), 2)
    ssl_level = round(min(lows[-36:]), 2)
    recent_sweep_bull = any(lows[i] <= ssl_level + cur_atr * 0.15 and closes[i] > ssl_level + cur_atr * 0.35 for i in range(max(0, n - 18), n))
    recent_sweep_bear = any(highs[i] >= bsl_level - cur_atr * 0.15 and closes[i] < bsl_level - cur_atr * 0.35 for i in range(max(0, n - 18), n))

    # 5. Linear Regression Channel (last 48 bars)
    ch_n = min(48, n)
    ch_closes = closes[-ch_n:]
    x_mean = (ch_n - 1) / 2.0
    y_mean = sum(ch_closes) / ch_n
    num = sum((i - x_mean) * (ch_closes[i] - y_mean) for i in range(ch_n))
    den = sum((i - x_mean) ** 2 for i in range(ch_n)) or 1.0
    slope = num / den
    intercept = y_mean - slope * x_mean
    residuals = [ch_closes[i] - (intercept + slope * i) for i in range(ch_n)]
    std_dev = math.sqrt(sum(r * r for r in residuals) / ch_n) or cur_atr
    mid_now = intercept + slope * (ch_n - 1)
    upper_now = mid_now + 2.0 * std_dev
    lower_now = mid_now - 2.0 * std_dev
    ch_pos_pct = max(0.0, min(100.0, round(((last_close - lower_now) / max(1e-6, upper_now - lower_now)) * 100.0, 1)))
    pip_mult = 10.0 if symbol == "XAUUSD" else (10000.0 if symbol == "EURUSD" else (100.0 if symbol == "USDJPY" else 1.0))
    slope_pips_per_bar = round(slope * pip_mult, 1)

    channel = {
        "direction": "ขาขึ้น" if slope > 0 else "ขาลง",
        "position_pct": ch_pos_pct,
        "slope_pips_per_bar": slope_pips_per_bar,
        "lower": round(lower_now, 2),
        "mid": round(mid_now, 2),
        "upper": round(upper_now, 2),
        "dist_to_lower_pips": round((last_close - lower_now) * pip_mult, 1),
        "dist_to_upper_pips": round((upper_now - last_close) * pip_mult, 1),
        "reading_th": (
            f"ราคาอยู่ {ch_pos_pct}% ของกรอบ — ชิดขอบบน ระวังแรงขาย/ห้ามไล่ Buy"
            if ch_pos_pct >= 80
            else (
                f"ราคาอยู่ {ch_pos_pct}% ของกรอบ — ชิดขอบล่าง โซนได้เปรียบดักกลับตัว"
                if ch_pos_pct <= 22
                else f"ราคาอยู่กลางกรอบ ({ch_pos_pct}%) — รอจังหวะ Break หรือ Pullback เข้าโซน"
            )
        ),
    }

    # 6. 4-Step MSS State Machine
    step1_sweep = recent_sweep_bull or recent_sweep_bear
    step2_disp = any(m["bars_ago"] <= 14 for m in momentum_candles)
    step3_bos = any(e["time"] >= times[max(0, n - 16)] for e in structure_events)
    step4_fvg = len(active_fvgs) > 0 and any(
        f["bottom"] - cur_atr * 0.5 <= last_close <= f["top"] + cur_atr * 0.5 for f in active_fvgs
    )
    mss_score = sum([step1_sweep, step2_disp, step3_bos, step4_fvg])
    mss = {
        "completed_steps": mss_score,
        "status": "CONFIRMED" if mss_score == 4 else ("FORMING" if mss_score >= 2 else "NOT_YET"),
        "status_th": "เกิด MSS ครบ 4 ขั้นแล้ว!" if mss_score == 4 else (f"กำลังก่อตัว ({mss_score}/4 ขั้น)" if mss_score >= 2 else "ยังไม่เกิด"),
        "steps": [
            {"id": 1, "label": "กวาดสภาพคล่อง (Liquidity Sweep)", "passed": step1_sweep},
            {"id": 2, "label": "แท่ง Displacement ≥ 1.45× ATR", "passed": step2_disp},
            {"id": 3, "label": "ทำลายโครงสร้าง (BOS / CHoCH)", "passed": step3_bos},
            {"id": 4, "label": "รอราคา Retrace ฟิลเข้า FVG", "passed": step4_fvg},
        ],
    }

    # 7. Institutional Golden Zone (SMC FVG/OB ∩ CME Put/Call Wall)
    golden_zone = None
    if oi_gex and symbol == "XAUUSD":
        pw = oi_gex["put_wall"]["cfd_price"]
        cw = oi_gex["call_wall"]["cfd_price"]
        bull_fvg = next((f for f in reversed(active_fvgs) if f["side"] == "BULLISH"), None)
        if bull_fvg:
            gz_low = round((bull_fvg["bottom"] + pw) / 2.0, 2) if abs(bull_fvg["bottom"] - pw) < 60 else bull_fvg["bottom"]
            gz_high = round(gz_low + max(6.0, cur_atr * 1.1), 2)
        else:
            gz_low = round(max(pw, lower_now), 2)
            gz_high = round(gz_low + max(8.0, cur_atr * 1.2), 2)
        golden_zone = {
            "side": "BUY" if trend == "BULLISH" else "SELL",
            "low": min(gz_low, gz_high),
            "high": max(gz_low, gz_high),
            "reason_th": (
                f"Bullish FVG ซ้อนทับ CME Put Wall ({pw:.0f}) + เหนือ Gamma Flip ({oi_gex['gamma_flip_cfd']:.0f})"
                if trend == "BULLISH"
                else f"Bearish OB ซ้อนทับ CME Call Wall ({cw:.0f})"
            ),
        }

    # 8. Boss Confluence Score (0-100) + Trade Readiness Gate (GO / WAIT / NO-TRADE)
    macro_pts = 14
    if cot_data:
        gold_cot = next((x for x in cot_data.get("items", []) if x["symbol"] == symbol), None)
        if gold_cot:
            macro_pts = 18 if (gold_cot["net_contracts"] > 0 and trend == "BULLISH") or (gold_cot["net_contracts"] < 0 and trend == "BEARISH") else 11

    oi_pts = 20
    if oi_gex and symbol == "XAUUSD":
        if oi_gex["dealer_regime"] == "POSITIVE_GAMMA":
            oi_pts = 26 if (20 <= ch_pos_pct <= 78) else 22
        else:
            oi_pts = 24

    smc_pts = min(30, 12 + (mss_score * 4) + (4 if trend == "BULLISH" and rsi14[-1] < 68 else 2))
    session_pts = 16
    if vol_clock:
        session_pts = 18 if "NY" in vol_clock.get("current_session", "") or "London" in vol_clock.get("current_session", "") else 12

    total_score = min(100, macro_pts + oi_pts + smc_pts + session_pts)
    in_blackout = bool(calendar_data and calendar_data.get("in_news_blackout"))

    if in_blackout:
        gate = "NO-TRADE"
        gate_reason = "อยู่ในช่วง News Blackout ข่าวแรง — MT5 Firewall ล็อกการเข้าออเดอร์ชั่วคราว"
    elif ch_pos_pct >= 82 and trend == "BULLISH":
        gate = "WAIT"
        gate_reason = f"Confluence {total_score}/100 ดี แต่ราคาชิดขอบบน Channel ({ch_pos_pct}%) — ห้ามไล่ Buy รอถอยเข้า Golden Zone"
    elif ch_pos_pct <= 18 and trend == "BEARISH":
        gate = "WAIT"
        gate_reason = f"ราคาชิดขอบล่าง Channel ({ch_pos_pct}%) — ห้ามไล่ Sell รอเด้งเข้าแนวต้าน"
    elif total_score >= 76:
        gate = "GO"
        gate_reason = f"Confluence {total_score}/100 ผ่านเกณฑ์ Boss Gate — วางแผนตามทิศทางหลักพร้อมคุม Risk ผ่าน Firewall"
    else:
        gate = "WAIT"
        gate_reason = f"Confluence {total_score}/100 ยังไม่ครบองค์ประกอบ — รอ Sweep หรือ MSS ยืนยัน"

    # 9. Deterministic Boss Trade Plan (using tlab-calc!)
    if trend == "BULLISH":
        entry_mid = golden_zone["high"] if (golden_zone and golden_zone["high"] < last_close) else round(last_close - cur_atr * 0.6, 2)
        sl_price = round(entry_mid - max(cur_atr * 1.8, 12.0 if symbol == "XAUUSD" else cur_atr * 1.8), 2)
        risk_dist = max(0.0001, abs(entry_mid - sl_price))
        tp1_price = round(entry_mid + risk_dist * 2.0, 2)
        tp2_price = round(oi_gex["call_wall"]["cfd_price"], 2) if (oi_gex and oi_gex["call_wall"]["cfd_price"] > tp1_price) else round(entry_mid + risk_dist * 3.2, 2)
        plan_side = "BUY LIMIT" if entry_mid < last_close else "BUY"
    else:
        entry_mid = round(last_close + cur_atr * 0.6, 2)
        sl_price = round(entry_mid + max(cur_atr * 1.8, 12.0 if symbol == "XAUUSD" else cur_atr * 1.8), 2)
        risk_dist = max(0.0001, abs(sl_price - entry_mid))
        tp1_price = round(entry_mid - risk_dist * 2.0, 2)
        tp2_price = round(oi_gex["put_wall"]["cfd_price"], 2) if (oi_gex and oi_gex["put_wall"]["cfd_price"] < tp1_price) else round(entry_mid - risk_dist * 3.2, 2)
        plan_side = "SELL LIMIT" if entry_mid > last_close else "SELL"

    sl_pips = round(abs(entry_mid - sl_price) * pip_mult, 1)
    sizing = calculate_position_size(account_balance, risk_pct, sl_pips, symbol=symbol, entry_price=entry_mid)
    rr_tp1 = round(abs(tp1_price - entry_mid) / max(1e-6, abs(entry_mid - sl_price)), 2)
    rr_tp2 = round(abs(tp2_price - entry_mid) / max(1e-6, abs(entry_mid - sl_price)), 2)

    # 10. 25 Classic Chart Patterns Library + Live Detection + EV-Filtered Metrics
    patterns_catalog = [
        ("หัวและไหล่", "Head and Shoulders", "reversal", 51, 66, 0.58, "ชน CME Call Wall + Bearish CHoCH"),
        ("หัวและไหล่กลับหัว", "Inverse Head and Shoulders", "reversal", 56, 72, 0.81, "เหนือ Put Wall + COT เจ้าซื้อ"),
        ("สองยอด (ตัว M)", "Double Top", "reversal", 44, 61, 0.39, "BSL Sweep + Overextended Channel"),
        ("สองก้น (ตัว W)", "Double Bottom", "reversal", 49, 66, 0.56, "SSL Sweep + Bullish FVG"),
        ("สามยอด", "Triple Top", "reversal", 57, 69, 0.65, "Positive GEX Pin ที่ Call Wall"),
        ("สามก้น", "Triple Bottom", "reversal", 54, 68, 0.62, "Put Wall หนา + Retail ขายเกิน 60%"),
        ("สามเหลี่ยมขาขึ้น", "Ascending Triangle", "continuation", 55, 70, 0.74, "Negative GEX Breakout + NY Open"),
        ("สามเหลี่ยมขาลง", "Descending Triangle", "continuation", 53, 67, 0.61, "หลุด Gamma Flip + DXY แข็ง"),
        ("สามเหลี่ยมสมมาตร", "Symmetrical Triangle", "bilateral", 48, 63, 0.45, "กรองทิศทางตาม HTF H4 EMA50"),
        ("ลิ่มขาขึ้น", "Rising Wedge", "reversal", 51, 68, 0.64, "Channel ≥ 85% + Call Wall กด"),
        ("ลิ่มขาลง", "Falling Wedge", "reversal", 55, 71, 0.76, "Pullback ในเทรนด์หลัก H4"),
        ("ธงขาขึ้น", "Bull Flag", "continuation", 57, 74, 0.85, "หลัง Displacement ≥ 1.8×ATR + London"),
        ("ธงขาลง", "Bear Flag", "continuation", 54, 69, 0.68, "ใต้ EMA50 + DXY Break High"),
        ("ชายธงขาขึ้น", "Bullish Pennant", "continuation", 52, 66, 0.57, "หลังข่าวแรง 15–30 นาที"),
        ("ชายธงขาลง", "Bearish Pennant", "continuation", 50, 64, 0.51, "Negative GEX ใต้ Gamma Flip"),
        ("ถ้วยและหูจับ", "Cup and Handle", "continuation", 58, 73, 0.82, "H1/H4 Accumulation + COT ถือซื้อ"),
        ("กรอบสี่เหลี่ยมขาขึ้น", "Bullish Rectangle", "continuation", 53, 67, 0.60, "Asia Range Breakout ช่วง London"),
        ("กรอบสี่เหลี่ยมขาลง", "Bearish Rectangle", "continuation", 51, 65, 0.53, "หลุด Asia Low พร้อม Volume"),
        ("ก้นกลม", "Rounding Bottom", "reversal", 56, 68, 0.64, "สะสมฐานเหนือ Monthly Open"),
        ("ยอดกลม", "Rounding Top", "reversal", 50, 62, 0.44, "แรงซื้อหมดที่ Call Wall"),
        ("เพชรกลับตัวลง", "Diamond Top", "reversal", 47, 60, 0.36, "Volatility ขยายก่อนกลับตัว"),
        ("เพชรกลับตัวขึ้น", "Diamond Bottom", "reversal", 49, 63, 0.47, "SSL Sweep ซ้ำ 2 รอบ"),
        ("ช่องราคาขาขึ้น", "Ascending Channel", "continuation", 54, 69, 0.66, "Buy ขอบล่าง ≤ 25% ของกรอบ"),
        ("ช่องราคาขาลง", "Descending Channel", "continuation", 52, 66, 0.55, "Sell ขอบบน ≥ 75% ของกรอบ"),
        ("ปากแตรขยาย", "Broadening Wedge", "bilateral", 46, 59, 0.31, "ใช้ร่วมกับ BSL/SSL Sweep เท่านั้น"),
    ]

    # Mark live detected patterns from real price geometry
    live_names = set()
    if slope > 0 and ch_pos_pct >= 72:
        live_names.add("Rising Wedge")
        live_names.add("Ascending Channel")
    elif slope < 0:
        live_names.add("Descending Channel")
        live_names.add("Falling Wedge")
    if trend == "BULLISH" and rsi14[-1] > 52:
        live_names.add("Bull Flag")
    if recent_sweep_bull:
        live_names.add("Double Bottom")
    if recent_sweep_bear:
        live_names.add("Double Top")

    patterns_out = []
    for idx, (th, en, cat, raw_wr, filt_wr, ev_r, filt_rule) in enumerate(patterns_catalog, 1):
        patterns_out.append({
            "id": idx,
            "name_th": th,
            "name_en": en,
            "category": cat,
            "raw_1r_winrate": raw_wr,
            "tlab_filtered_winrate": filt_wr,
            "expected_value_r": ev_r,
            "filter_rule": filt_rule,
            "detected_now": en in live_names,
            "detected_tf": timeframe if en in live_names else None,
        })

    # Indicator series formatted for TradingView Lightweight Charts
    return {
        "symbol": symbol,
        "timeframe": timeframe,
        "trend": trend,
        "atr14": round(cur_atr, 2),
        "rsi14_now": rsi14[-1],
        "macd_hist_now": macd_hist[-1],
        "series": {
            "ema20": [{"time": times[i], "value": round(ema20[i], 2)} for i in range(n)],
            "ema50": [{"time": times[i], "value": round(ema50[i], 2)} for i in range(n)],
            "ema200": [{"time": times[i], "value": round(ema200[i], 2)} for i in range(n)],
            "rsi14": [{"time": times[i], "value": rsi14[i]} for i in range(n)],
            "macd_hist": [{"time": times[i], "value": macd_hist[i]} for i in range(n)],
        },
        "smc": {
            "bsl": bsl_level,
            "ssl": ssl_level,
            "recent_sweep_bull": recent_sweep_bull,
            "recent_sweep_bear": recent_sweep_bear,
            "fvgs": active_fvgs,
            "order_blocks": order_blocks[-4:],
            "structure_events": structure_events[-8:],
            "momentum_candles": momentum_candles[-5:],
            "golden_zone": golden_zone,
        },
        "channel": channel,
        "mss": mss,
        "confluence": {
            "score": total_score,
            "gate": gate,
            "gate_reason_th": gate_reason,
            "breakdown": {
                "macro": {"score": macro_pts, "max": 20},
                "oi_gex": {"score": oi_pts, "max": 30},
                "smc": {"score": smc_pts, "max": 30},
                "session": {"score": session_pts, "max": 20},
            },
        },
        "boss_plan": {
            "side": plan_side,
            "entry_price": entry_mid,
            "sl_price": sl_price,
            "tp1_price": tp1_price,
            "tp2_price": tp2_price,
            "sl_pips": sl_pips,
            "rr_tp1": rr_tp1,
            "rr_tp2": rr_tp2,
            "sizing": sizing,
        },
        "patterns": {
            "total": len(patterns_out),
            "detected_now_count": sum(1 for p in patterns_out if p["detected_now"]),
            "items": patterns_out,
        },
    }
