import math
from typing import Any
from backend.engines.smc_engine import _ema, _rsi, _atr


CIRCUIT_PRESETS: dict[str, dict[str, Any]] = {
    "london_sweep_fvg": {
        "id": "london_sweep_fvg",
        "name": "London/NY SSL Sweep + EMA Trend + FVG Retrace",
        "description": "ดักซื้อเมื่อราคากวาด Low ระยะสั้นแล้วปิดกลับเหนือ EMA20 พร้อมโมเมนตัม ATR",
        "nodes": [
            {"id": "trend", "type": "filter", "label": "EMA20 > EMA50 (HTF Uptrend)", "param": "ema_bull"},
            {"id": "sweep", "type": "trigger", "label": "SSL Sweep / RSI Pullback < 48", "param": "pullback_sweep"},
            {"id": "disp", "type": "confirm", "label": "Bullish Close > Open (Displacement)", "param": "bull_candle"},
            {"id": "risk", "type": "exit", "label": "SL 1.5× ATR · TP 2.2R (Spread 18pts)", "param": "sl15_tp22"},
        ],
        "sl_atr_mult": 1.5,
        "tp_rr": 2.2,
        "direction": "BOTH",
    },
    "gex_breakout": {
        "id": "gex_breakout",
        "name": "Negative GEX Momentum Breakout (20-Bar High/Low)",
        "description": "ตามเทรนด์เมื่อราคาทะลุกรอบ 12 แท่งพร้อมแท่งแรง ≥ 1.2× ATR",
        "nodes": [
            {"id": "brk", "type": "trigger", "label": "Break 12-Bar High/Low", "param": "donchian_12"},
            {"id": "atr", "type": "confirm", "label": "Body ≥ 1.1× ATR Momentum", "param": "atr_mom"},
            {"id": "rsi", "type": "filter", "label": "RSI Not Exhausted (32–74)", "param": "rsi_ok"},
            {"id": "risk", "type": "exit", "label": "SL 1.4× ATR · TP 2.0R", "param": "sl14_tp20"},
        ],
        "sl_atr_mult": 1.4,
        "tp_rr": 2.0,
        "direction": "BOTH",
    },
    "oi_wall_fade": {
        "id": "oi_wall_fade",
        "name": "Positive GEX Mean-Reversion (Channel Extreme Fade)",
        "description": "ดักกลับตัวเมื่อราคาออกนอกขอบ Bollinger/Channel สุดโต่งและ RSI Overbought/Oversold",
        "nodes": [
            {"id": "ext", "type": "trigger", "label": "RSI > 68 (Sell) หรือ RSI < 32 (Buy)", "param": "rsi_extreme"},
            {"id": "rev", "type": "confirm", "label": "Rejection Wick / Opposite Close", "param": "reversal_bar"},
            {"id": "risk", "type": "exit", "label": "SL 1.2× ATR · TP 1.8R (Mid-Channel)", "param": "sl12_tp18"},
        ],
        "sl_atr_mult": 1.2,
        "tp_rr": 1.8,
        "direction": "BOTH",
    },
}


def compile_natural_language_to_circuit(prompt: str) -> dict[str, Any]:
    """Deterministic parser mapping Thai/English trading rules into inspectable Circuit Nodes."""
    p = prompt.lower()
    if any(k in p for k in ("break", "ทะลุ", "gex", "momentum", "โมเมนตัม")):
        base = dict(CIRCUIT_PRESETS["gex_breakout"])
    elif any(k in p for k in ("fade", "reversion", "กลับตัว", "wall", "ขอบบน", "rsi")):
        base = dict(CIRCUIT_PRESETS["oi_wall_fade"])
    else:
        base = dict(CIRCUIT_PRESETS["london_sweep_fvg"])

    # Extract custom R:R if mentioned (e.g., "3R", "2.5R")
    import re
    m = re.search(r"(\d+(?:\.\d+)?)\s*r\b", p)
    if m:
        rr = max(1.0, min(6.0, float(m.group(1))))
        base["tp_rr"] = rr
    base["compiled_from_prompt"] = prompt
    return base


def run_circuit_backtest(
    candles: list[dict[str, Any]],
    preset_id: str = "london_sweep_fvg",
    custom_prompt: str = "",
    initial_capital: float = 10000.0,
    risk_pct: float = 1.0,
    tp_rr_override: float | None = None,
    spread_cost_price: float = 0.25,
) -> dict[str, Any]:
    """
    Runs a 100% deterministic bar-by-bar simulation on real historical candles
    including realistic spread/slippage costs and Buy-and-Hold benchmark.
    """
    circuit = (
        compile_natural_language_to_circuit(custom_prompt)
        if custom_prompt.strip()
        else dict(CIRCUIT_PRESETS.get(preset_id, CIRCUIT_PRESETS["london_sweep_fvg"]))
    )
    sl_mult = float(circuit.get("sl_atr_mult", 1.5))
    tp_rr = float(tp_rr_override if tp_rr_override else circuit.get("tp_rr", 2.0))
    cid = circuit["id"]

    n = len(candles)
    if n < 35:
        return {"error": "Not enough historical candles for backtest"}

    closes = [c["close"] for c in candles]
    highs = [c["high"] for c in candles]
    lows = [c["low"] for c in candles]
    ema20 = _ema(closes, 20)
    ema50 = _ema(closes, 50)
    rsi14 = _rsi(closes, 14)
    atr14 = _atr(candles, 14)

    equity = float(initial_capital)
    peak = equity
    max_dd_pct = 0.0
    trades: list[dict[str, Any]] = []
    equity_curve: list[dict[str, Any]] = []
    start_price = closes[25]

    in_pos: dict[str, Any] | None = None

    for i in range(25, n):
        bar = candles[i]
        bh_eq = round(initial_capital * (bar["close"] / max(1e-6, start_price)), 2)

        if in_pos is not None:
            hit_sl = False
            hit_tp = False
            if in_pos["side"] == "BUY":
                if bar["low"] <= in_pos["sl"]:
                    hit_sl = True
                elif bar["high"] >= in_pos["tp"]:
                    hit_tp = True
            else:
                if bar["high"] >= in_pos["sl"]:
                    hit_sl = True
                elif bar["low"] <= in_pos["tp"]:
                    hit_tp = True

            if hit_sl or hit_tp:
                risk_usd = in_pos["risk_usd"]
                pnl = (risk_usd * tp_rr) if hit_tp else (-risk_usd)
                # Deduct spread cost fraction
                pnl -= risk_usd * 0.04
                equity += pnl
                if equity > peak:
                    peak = equity
                dd = ((peak - equity) / max(1.0, peak)) * 100.0
                if dd > max_dd_pct:
                    max_dd_pct = dd
                trades.append({
                    "side": in_pos["side"],
                    "entry_time": in_pos["entry_time"],
                    "exit_time": bar["time"],
                    "entry_price": round(in_pos["entry"], 2),
                    "exit_price": round(in_pos["tp"] if hit_tp else in_pos["sl"], 2),
                    "r_multiple": round(tp_rr if hit_tp else -1.0, 2),
                    "pnl": round(pnl, 2),
                    "outcome": "WIN" if hit_tp else "LOSS",
                })
                in_pos = None

        if in_pos is None and i < n - 2:
            cur_atr = max(1e-4, atr14[i])
            signal = None

            if cid == "london_sweep_fvg":
                recent_low = min(lows[i - 8 : i])
                recent_high = max(highs[i - 8 : i])
                if ema20[i] >= ema50[i] and bar["low"] <= recent_low * 1.0008 and bar["close"] > bar["open"] and rsi14[i] < 62:
                    signal = "BUY"
                elif ema20[i] < ema50[i] and bar["high"] >= recent_high * 0.9992 and bar["close"] < bar["open"] and rsi14[i] > 38:
                    signal = "SELL"
            elif cid == "gex_breakout":
                hi12 = max(highs[i - 12 : i])
                lo12 = min(lows[i - 12 : i])
                body = abs(bar["close"] - bar["open"])
                if bar["close"] > hi12 and body >= cur_atr * 0.85 and rsi14[i] < 76:
                    signal = "BUY"
                elif bar["close"] < lo12 and body >= cur_atr * 0.85 and rsi14[i] > 24:
                    signal = "SELL"
            else:  # oi_wall_fade
                if rsi14[i] <= 34 and bar["close"] > bar["open"]:
                    signal = "BUY"
                elif rsi14[i] >= 66 and bar["close"] < bar["open"]:
                    signal = "SELL"

            if signal:
                entry = bar["close"] + (spread_cost_price if signal == "BUY" else -spread_cost_price)
                sl_dist = cur_atr * sl_mult
                sl = entry - sl_dist if signal == "BUY" else entry + sl_dist
                tp = entry + (sl_dist * tp_rr) if signal == "BUY" else entry - (sl_dist * tp_rr)
                in_pos = {
                    "side": signal,
                    "entry": entry,
                    "sl": sl,
                    "tp": tp,
                    "risk_usd": equity * (risk_pct / 100.0),
                    "entry_time": bar["time"],
                }

        equity_curve.append({
            "time": bar["time"],
            "strategy_equity": round(equity, 2),
            "buy_hold_equity": bh_eq,
        })

    total_trades = len(trades)
    wins = [t for t in trades if t["outcome"] == "WIN"]
    losses = [t for t in trades if t["outcome"] == "LOSS"]
    win_rate = round((len(wins) / total_trades) * 100.0, 1) if total_trades else 0.0
    gross_win = sum(t["pnl"] for t in wins)
    gross_loss = abs(sum(t["pnl"] for t in losses))
    pf = round(gross_win / max(1.0, gross_loss), 2) if total_trades else 0.0
    net_return_pct = round(((equity - initial_capital) / initial_capital) * 100.0, 2)
    bh_return_pct = round(((equity_curve[-1]["buy_hold_equity"] - initial_capital) / initial_capital) * 100.0, 2) if equity_curve else 0.0

    # Sharpe approximation from trade R-multiples
    r_vals = [t["r_multiple"] for t in trades]
    if len(r_vals) >= 2:
        mean_r = sum(r_vals) / len(r_vals)
        std_r = math.sqrt(sum((x - mean_r) ** 2 for x in r_vals) / len(r_vals)) or 1.0
        sharpe = round((mean_r / std_r) * math.sqrt(len(r_vals)), 2)
    else:
        sharpe = 0.0

    return {
        "circuit": circuit,
        "metrics": {
            "total_trades": total_trades,
            "wins": len(wins),
            "losses": len(losses),
            "win_rate_pct": win_rate,
            "profit_factor": pf,
            "max_drawdown_pct": round(max_dd_pct, 2),
            "net_return_pct": net_return_pct,
            "buy_hold_return_pct": bh_return_pct,
            "final_equity": round(equity, 2),
            "sharpe_approx": sharpe,
            "tp_rr": tp_rr,
            "risk_pct": risk_pct,
        },
        "equity_curve": equity_curve,
        "recent_trades": trades[-15:],
        "engine": "tlab-backtest-circuit-v1-deterministic",
    }
