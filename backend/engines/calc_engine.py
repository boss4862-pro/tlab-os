import hashlib
import hmac
import json
import math
import random
from typing import Any
from backend.config import settings


def sign_payload(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    key = settings.calc_signing_key
    if not key:
        from backend.auth import get_jwt_secret
        key = get_jwt_secret()
    return hmac.new(
        key.encode("utf-8"),
        canonical.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()[:16]


def calculate_position_size(
    account_balance: float,
    risk_pct: float,
    sl_pips: float,
    symbol: str = "XAUUSD",
    entry_price: float = 3650.0,
    leverage: float = 100.0,
) -> dict[str, Any]:
    """
    100% Deterministic position sizing engine (Zero LLM hallucination).
    XAUUSD convention: 1 standard lot = 100 oz, 1 pip = $0.10 price move => $10/pip per 1.00 lot.
    EURUSD convention: 1 standard lot = 100,000 units, 1 pip = 0.0001 => $10/pip per 1.00 lot.
    USDJPY convention: 1 standard lot = 100,000 units, 1 pip = 0.01 => ~(1000 / entry_price)/pip.
    BTCUSD convention: 1 lot = 1 BTC, 1 pip = $1.00 => $1/pip per 1.00 lot.
    """
    sym = symbol.upper().replace("/", "")
    risk_usd = round(account_balance * (risk_pct / 100.0), 2)

    if sym in ("XAUUSD", "GOLD"):
        pip_value_per_lot = 10.0
        contract_size = 100.0
        pip_size = 0.10
    elif sym == "EURUSD":
        pip_value_per_lot = 10.0
        contract_size = 100000.0
        pip_size = 0.0001
    elif sym == "USDJPY":
        px = entry_price if entry_price > 10 else 152.0
        pip_value_per_lot = round(1000.0 / px, 4)
        contract_size = 100000.0
        pip_size = 0.01
    elif sym in ("BTCUSD", "BTCUSDT"):
        pip_value_per_lot = 1.0
        contract_size = 1.0
        pip_size = 1.0
    else:
        pip_value_per_lot = 10.0
        contract_size = 100000.0
        pip_size = 0.0001

    sl_safe = max(0.5, float(sl_pips))
    raw_lots = risk_usd / (sl_safe * pip_value_per_lot)
    lots = max(0.01, round(raw_lots, 2))
    actual_risk_usd = round(lots * sl_safe * pip_value_per_lot, 2)
    actual_risk_pct = round((actual_risk_usd / max(1.0, account_balance)) * 100.0, 3)

    notional_usd = lots * contract_size * (entry_price if sym != "USDJPY" else 1.0)
    margin_required = round(notional_usd / max(1.0, leverage), 2)
    sl_price_distance = round(sl_safe * pip_size, 4)

    result = {
        "symbol": sym,
        "account_balance": round(account_balance, 2),
        "target_risk_pct": round(risk_pct, 3),
        "target_risk_usd": risk_usd,
        "sl_pips": sl_safe,
        "sl_price_distance": sl_price_distance,
        "pip_value_per_lot": pip_value_per_lot,
        "recommended_lots": lots,
        "actual_risk_usd": actual_risk_usd,
        "actual_risk_pct": actual_risk_pct,
        "estimated_margin_usd": margin_required,
        "leverage": leverage,
        "formula": "lots = (balance * risk_pct / 100) / (sl_pips * pip_value_per_lot)",
    }
    result["signature"] = sign_payload(result)
    result["engine"] = "tlab-calc-v1-deterministic"
    return result


def calculate_kelly_ev(win_rate_pct: float, reward_risk: float, risk_pct: float = 1.0) -> dict[str, Any]:
    p = max(0.01, min(0.99, win_rate_pct / 100.0))
    q = 1.0 - p
    b = max(0.1, float(reward_risk))

    ev_r = (p * b) - q
    full_kelly = max(0.0, (p - (q / b))) * 100.0
    half_kelly = full_kelly * 0.5
    quarter_kelly = full_kelly * 0.25
    breakeven_wr = (1.0 / (1.0 + b)) * 100.0

    # Approximate risk of 20% drawdown at given risk_pct
    if ev_r <= 0:
        risk_of_20dd = 99.9
    else:
        units = 20.0 / max(0.1, risk_pct)
        edge_ratio = max(0.01, min(0.99, (1.0 - (ev_r / b)) / (1.0 + (ev_r / b))))
        risk_of_20dd = min(99.9, round((edge_ratio ** units) * 100.0, 2))

    result = {
        "win_rate_pct": round(win_rate_pct, 2),
        "reward_risk": round(b, 2),
        "expectancy_r": round(ev_r, 4),
        "breakeven_win_rate_pct": round(breakeven_wr, 2),
        "full_kelly_pct": round(full_kelly, 2),
        "half_kelly_pct": round(half_kelly, 2),
        "quarter_kelly_pct": round(quarter_kelly, 2),
        "profit_factor_theoretical": round((p * b) / max(0.0001, q), 2),
        "risk_of_20pct_dd": risk_of_20dd,
        "verdict": "POSITIVE_EDGE" if ev_r > 0.15 else ("MARGINAL_EDGE" if ev_r > 0 else "NEGATIVE_EDGE"),
    }
    result["signature"] = sign_payload(result)
    result["engine"] = "tlab-calc-v1-deterministic"
    return result


def run_monte_carlo(
    account_balance: float,
    risk_pct: float,
    win_rate_pct: float,
    reward_risk: float,
    num_trades: int = 50,
    num_runs: int = 500,
    ruin_dd_pct: float = 10.0,
    seed: int | None = 42,
) -> dict[str, Any]:
    rng = random.Random(seed)
    p = max(0.05, min(0.95, win_rate_pct / 100.0))
    risk_frac = max(0.001, min(0.2, risk_pct / 100.0))
    rr = max(0.2, float(reward_risk))
    n_runs = max(50, min(2000, int(num_runs)))
    n_trades = max(10, min(200, int(num_trades)))

    final_equities: list[float] = []
    max_dds: list[float] = []
    ruin_count = 0
    sample_paths: list[list[float]] = []

    for r in range(n_runs):
        eq = float(account_balance)
        peak = eq
        worst_dd = 0.0
        ruined = False
        path = [round(eq, 2)]

        for _ in range(n_trades):
            if rng.random() < p:
                eq += eq * risk_frac * rr
            else:
                eq -= eq * risk_frac
            if eq > peak:
                peak = eq
            dd = ((peak - eq) / max(1.0, peak)) * 100.0
            if dd > worst_dd:
                worst_dd = dd
            if dd >= ruin_dd_pct:
                ruined = True
            if r < 24:
                path.append(round(eq, 2))

        if ruined:
            ruin_count += 1
        final_equities.append(eq)
        max_dds.append(worst_dd)
        if r < 24:
            sample_paths.append(path)

    final_equities.sort()
    max_dds.sort()

    def pct(arr: list[float], q: float) -> float:
        idx = min(len(arr) - 1, max(0, int(len(arr) * q)))
        return round(arr[idx], 2)

    summary = {
        "runs": n_runs,
        "trades_per_run": n_trades,
        "start_balance": round(account_balance, 2),
        "p5_final_equity": pct(final_equities, 0.05),
        "median_final_equity": pct(final_equities, 0.50),
        "p95_final_equity": pct(final_equities, 0.95),
        "median_max_dd_pct": pct(max_dds, 0.50),
        "p95_max_dd_pct": pct(max_dds, 0.95),
        "prob_hit_ruin_dd_pct": round((ruin_count / n_runs) * 100.0, 2),
        "ruin_threshold_dd_pct": ruin_dd_pct,
        "prob_profitable_pct": round((sum(1 for e in final_equities if e > account_balance) / n_runs) * 100.0, 2),
    }
    summary["signature"] = sign_payload(summary)
    summary["sample_paths"] = sample_paths
    summary["engine"] = "tlab-calc-v1-deterministic"
    return summary


def black_scholes_gamma(spot: float, strike: float, t_years: float, iv: float, r: float = 0.045) -> tuple[float, float]:
    """Returns (call_delta, gamma) via exact Black-Scholes formula."""
    if spot <= 0 or strike <= 0 or t_years <= 0 or iv <= 0:
        return (0.5, 0.0)
    sqrt_t = math.sqrt(t_years)
    d1 = (math.log(spot / strike) + (r + 0.5 * iv * iv) * t_years) / (iv * sqrt_t)
    nd1 = 0.5 * (1.0 + math.erf(d1 / math.sqrt(2.0)))
    pdf_d1 = math.exp(-0.5 * d1 * d1) / math.sqrt(2.0 * math.pi)
    gamma = pdf_d1 / (spot * iv * sqrt_t)
    return (nd1, gamma)
