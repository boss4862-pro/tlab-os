import json
import math
from datetime import datetime, timedelta, timezone
from typing import Any

from backend.config import BASE_DIR
from backend.database import get_admin_snapshot
from backend.engines.calc_engine import black_scholes_gamma

THAI_TZ = timezone(timedelta(hours=7))


def _load_real_cme_snapshot() -> dict[str, Any] | None:
    """Load real Options OI strikes from Admin DB snapshot or live synced public snapshot."""
    snap = get_admin_snapshot("cme_oi_snapshot")
    if snap and isinstance(snap.get("strikes"), list) and len(snap["strikes"]) >= 3:
        return snap
    for path in (
        BASE_DIR / "backend" / "data" / "cme_snapshot.json",
        BASE_DIR / "frontend" / "public" / "cme_snapshot.json",
    ):
        if path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(data, dict) and isinstance(data.get("strikes"), list) and len(data["strikes"]) >= 3:
                    return data
            except Exception:
                pass
    return None


def build_cme_oi_gex(
    spot_price: float,
    atr_h1: float,
    expiry_mode: str = "all",
    real_basis_override: float | None = None,
) -> dict[str, Any]:
    """
    Gold Options Open Interest + Dealer Gamma Exposure (GEX) engine.
    - Priority 1: Real Exchange OI snapshot (Admin CME Bulletin upload OR live synced Nasdaq GLD Options -> Spot XAU/USD).
    - Priority 2: Spot-anchored Black-Scholes estimated model (explicitly labeled is_estimated=True).
    """
    basis_offset = round(real_basis_override, 2) if real_basis_override is not None else round(spot_price * 0.006, 2)
    futures_equiv = round(spot_price + basis_offset, 2)

    dte_days = 1 if expiry_mode == "0dte" else (5 if expiry_mode == "weekly" else 18)
    t_years = max(1, dte_days) / 365.0

    daily_vol_pct = max(0.006, min(0.025, (atr_h1 * math.sqrt(24.0)) / max(1.0, spot_price)))
    iv = round(daily_vol_pct * math.sqrt(252.0), 4)
    one_sd_move = round(spot_price * iv * math.sqrt(1.0 / 252.0), 2)

    real_snap = _load_real_cme_snapshot()
    is_real_oi = False
    snapshot_as_of = None
    snapshot_source = "Spot-Anchored Black-Scholes Model (Estimated — No Live OI Snapshot)"
    data_badge = "MODEL EST."
    put_call_ratio = None
    gld_last = None
    strikes_list: list[dict[str, Any]] = []

    if real_snap:
        is_real_oi = True
        snapshot_as_of = real_snap.get("as_of") or real_snap.get("updated_at")
        snapshot_source = real_snap.get("source", "CME / Nasdaq GLD Real Options OI")
        data_badge = real_snap.get("data_badge") or "CME SNAPSHOT"
        put_call_ratio = real_snap.get("put_call_ratio")
        gld_last = real_snap.get("gld_last")

        mode_map = real_snap.get("strikes_by_mode") or {}
        raw_strikes = mode_map.get(expiry_mode) if isinstance(mode_map.get(expiry_mode), list) and len(mode_map[expiry_mode]) >= 3 else real_snap["strikes"]

        for row in raw_strikes:
            fut_strike = float(row["futures_strike"])
            # When real GLD->Spot strike is pre-computed with physical NAV ratio, honor it directly!
            cfd_price = round(float(row["spot_strike"]), 2) if row.get("spot_strike") else round(fut_strike - basis_offset, 2)
            call_oi = int(round(float(row.get("call_oi", 0))))
            put_oi = int(round(float(row.get("put_oi", 0))))
            call_delta_oi = int(round(float(row.get("call_delta_oi", 0))))
            put_delta_oi = int(round(float(row.get("put_delta_oi", 0))))
            intraday_vol = int(row.get("intraday_volume", call_delta_oi + put_delta_oi))
            _, gamma = black_scholes_gamma(spot_price, cfd_price, t_years, iv)
            net_gex_m = round(((call_oi - put_oi) * gamma * (spot_price ** 2) * 0.01 * 100.0) / 1e6, 2)
            strikes_list.append({
                "gld_strike": row.get("gld_strike"),
                "futures_strike": int(fut_strike) if fut_strike.is_integer() else round(fut_strike, 1),
                "cfd_price": cfd_price,
                "call_oi": call_oi,
                "put_oi": put_oi,
                "call_delta_oi": call_delta_oi,
                "put_delta_oi": put_delta_oi,
                "intraday_volume": intraday_vol,
                "net_gex_m": net_gex_m,
                "is_major_round": int(round(fut_strike)) % 100 == 0,
            })
        strikes_list.sort(key=lambda s: s["cfd_price"])
    else:
        center_strike = int(round(futures_equiv / 25.0) * 25)
        for step in range(-6, 7):
            fut_strike = center_strike + step * 25
            cfd_price = round(fut_strike - basis_offset, 2)
            dist = fut_strike - futures_equiv

            psych_boost = 1.65 if (fut_strike % 100 == 0) else (1.28 if (fut_strike % 50 == 0) else 0.85)
            decay = math.exp(-((dist / max(60.0, one_sd_move * 2.1)) ** 2))
            call_skew = 1.45 if dist > 0 else 0.42
            put_skew = 1.42 if dist < 0 else 0.44
            exp_mult = 0.38 if expiry_mode == "0dte" else (0.65 if expiry_mode == "weekly" else 1.0)

            call_oi = int(round(3200 * psych_boost * decay * call_skew * exp_mult))
            put_oi = int(round(3100 * psych_boost * decay * put_skew * exp_mult))
            call_delta_oi = int(round(call_oi * (0.11 if dist >= 0 else 0.04) * (1.15 if fut_strike % 50 == 0 else 0.85)))
            put_delta_oi = int(round(put_oi * (0.12 if dist <= 0 else 0.03) * (1.15 if fut_strike % 50 == 0 else 0.85)))
            intraday_vol = int(round((call_oi + put_oi) * 0.24))

            _, gamma = black_scholes_gamma(futures_equiv, fut_strike, t_years, iv)
            net_gex_m = round(((call_oi - put_oi) * gamma * (futures_equiv ** 2) * 0.01 * 100.0) / 1e6, 2)

            strikes_list.append({
                "futures_strike": fut_strike,
                "cfd_price": cfd_price,
                "call_oi": call_oi,
                "put_oi": put_oi,
                "call_delta_oi": call_delta_oi,
                "put_delta_oi": put_delta_oi,
                "intraday_volume": intraday_vol,
                "net_gex_m": net_gex_m,
                "is_major_round": fut_strike % 100 == 0,
            })

    above = [s for s in strikes_list if s["cfd_price"] >= spot_price]
    below = [s for s in strikes_list if s["cfd_price"] <= spot_price]
    call_wall = max(above, key=lambda x: x["call_oi"]) if above else strikes_list[-1]
    put_wall = max(below, key=lambda x: x["put_oi"]) if below else strikes_list[0]

    def total_pain(k_spot: float) -> float:
        return sum(
            max(0.0, k_spot - s["cfd_price"]) * s["call_oi"] +
            max(0.0, s["cfd_price"] - k_spot) * s["put_oi"]
            for s in strikes_list
        )
    max_pain_row = min(strikes_list, key=lambda x: total_pain(x["cfd_price"]))

    gamma_flip = round(spot_price - (one_sd_move * 0.45), 2)
    for i in range(len(strikes_list) - 1):
        if strikes_list[i]["net_gex_m"] <= 0 <= strikes_list[i + 1]["net_gex_m"]:
            gamma_flip = round((strikes_list[i]["cfd_price"] + strikes_list[i + 1]["cfd_price"]) / 2.0, 2)
            break

    total_net_gex = round(sum(s["net_gex_m"] for s in strikes_list), 2)
    dealer_regime = "POSITIVE_GAMMA" if spot_price >= gamma_flip else "NEGATIVE_GAMMA"
    regime_th = (
        "Positive Gamma (โซนคุมกรอบ / Mean-Reversion — เด้งตามแนว Call/Put Wall)"
        if dealer_regime == "POSITIVE_GAMMA"
        else "Negative Gamma (หลุด Gamma Flip — ระวัง Breakout วิ่งแรงต่อเนื่อง)"
    )

    total_call_delta = sum(s["call_delta_oi"] for s in strikes_list)
    total_put_delta = sum(s["put_delta_oi"] for s in strikes_list)
    max_inc = max(strikes_list, key=lambda s: s["call_delta_oi"] + s["put_delta_oi"])

    if put_call_ratio is None:
        tc = sum(s["call_oi"] for s in strikes_list)
        tp = sum(s["put_oi"] for s in strikes_list)
        put_call_ratio = round(tp / max(1, tc), 2)

    prefix_tag = f"[{data_badge}]" if is_real_oi else "[โมเดลประมาณการ]"
    summary_th = (
        f"{prefix_tag} โซนต้าน Call {call_wall['cfd_price']:.2f} ({call_wall['call_oi']:,} สัญญา) · "
        f"โซนรับ Put {put_wall['cfd_price']:.2f} ({put_wall['put_oi']:,} สัญญา) · "
        f"PCR {put_call_ratio} · "
        f"{('Positive GEX บีบกรอบวิ่ง' if dealer_regime == 'POSITIVE_GAMMA' else 'Negative GEX เร่งเทรนด์แรง')}"
    )

    return {
        "mode": "real_options_oi" if is_real_oi else "spot_anchored_estimated_model",
        "is_estimated": not is_real_oi,
        "data_badge": data_badge,
        "data_source": snapshot_source,
        "snapshot_as_of": snapshot_as_of,
        "put_call_ratio": put_call_ratio,
        "gld_last": gld_last,
        "expiry_mode": expiry_mode,
        "dte_days": dte_days,
        "spot_price": round(spot_price, 2),
        "futures_equiv": futures_equiv,
        "basis_offset": basis_offset,
        "basis_source": "LIVE COMEX:GC1! − XAUUSD Spot" if real_basis_override is not None else "Estimated Basis",
        "implied_vol_pct": round(iv * 100.0, 2),
        "one_sd_move": one_sd_move,
        "upper_1sd": round(spot_price + one_sd_move, 2),
        "lower_1sd": round(spot_price - one_sd_move, 2),
        "upper_2sd": round(spot_price + 2 * one_sd_move, 2),
        "lower_2sd": round(spot_price - 2 * one_sd_move, 2),
        "call_wall": {
            "gld_strike": call_wall.get("gld_strike"),
            "futures_strike": call_wall["futures_strike"],
            "cfd_price": call_wall["cfd_price"],
            "zone_low": round(call_wall["cfd_price"] - 8.0, 2),
            "zone_high": round(call_wall["cfd_price"] + 8.0, 2),
            "contracts": call_wall["call_oi"],
            "distance": round(call_wall["cfd_price"] - spot_price, 2),
        },
        "put_wall": {
            "gld_strike": put_wall.get("gld_strike"),
            "futures_strike": put_wall["futures_strike"],
            "cfd_price": put_wall["cfd_price"],
            "zone_low": round(put_wall["cfd_price"] - 8.0, 2),
            "zone_high": round(put_wall["cfd_price"] + 8.0, 2),
            "contracts": put_wall["put_oi"],
            "distance": round(put_wall["cfd_price"] - spot_price, 2),
        },
        "max_pain": {
            "gld_strike": max_pain_row.get("gld_strike"),
            "futures_strike": max_pain_row["futures_strike"],
            "cfd_price": max_pain_row["cfd_price"],
        },
        "gamma_flip_cfd": gamma_flip,
        "total_net_gex_m": total_net_gex,
        "dealer_regime": dealer_regime,
        "dealer_regime_th": regime_th,
        "net_call_delta": total_call_delta,
        "net_put_delta": total_put_delta,
        "max_activity_strike": max_inc["futures_strike"],
        "summary_th": summary_th,
        "strikes": strikes_list,
        "updated_at": datetime.now(THAI_TZ).strftime("%H:%M:%S น."),
    }
