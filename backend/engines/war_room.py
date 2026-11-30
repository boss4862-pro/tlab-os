from typing import Any
from backend.engines.firewall_journal import evaluate_pretrade_firewall


def build_boss_war_room(
    symbol: str,
    timeframe: str,
    market: dict[str, Any],
    smc: dict[str, Any],
    oi_gex: dict[str, Any] | None,
    cot: dict[str, Any],
    calendar: dict[str, Any],
    vol_clock: dict[str, Any],
) -> dict[str, Any]:
    """
    TLaB 11-Agent Boss War Room (Zero-Hallucination Council).
    Every numeric claim is sourced strictly from deterministic engine outputs and tagged with its MCP tool ID.
    """
    price = market["price"]
    conf = smc["confluence"]
    plan = smc["boss_plan"]
    ch = smc["channel"]
    mss = smc["mss"]

    gold_cot = next((x for x in cot.get("items", []) if x["symbol"] == symbol), None)
    next_news = calendar.get("next_high_impact")

    fw = evaluate_pretrade_firewall(
        proposed_risk_usd=plan["sizing"]["actual_risk_usd"],
        in_news_blackout=calendar.get("in_news_blackout", False),
        current_spread_points=market.get("spread_points", 18.0),
    )

    agents = [
        {
            "role": "Macro & COT Hawk",
            "division": "Macro Intelligence",
            "tool_source": "tlab-intel · CFTC COT",
            "stance": "BULLISH" if (gold_cot and gold_cot["net_contracts"] > 0) else "NEUTRAL",
            "summary": (
                f"{symbol} เจ้ามือ (Non-Comm) ถือสถานะสุทธิ {gold_cot['net_contracts']:+,} สัญญา "
                f"(COT Index {gold_cot['cot_index_52w']}% · {gold_cot['divergence_signal']})"
                if gold_cot
                else "ไม่พบข้อมูล COT ของสินทรัพย์นี้"
            ),
        },
        {
            "role": "CME OI & GEX Quant",
            "division": "Institutional Options",
            "tool_source": "tlab-intel · Black-Scholes GEX",
            "stance": "PINNING" if (oi_gex and oi_gex["dealer_regime"] == "POSITIVE_GAMMA") else "BREAKOUT",
            "summary": (
                f"Dealer Regime: {oi_gex['dealer_regime']} (Gamma Flip {oi_gex['gamma_flip_cfd']:.2f}) · "
                f"Call Wall ต้าน {oi_gex['call_wall']['cfd_price']:.2f} ({oi_gex['call_wall']['contracts']:,} สัญญา) · "
                f"Put Wall รับ {oi_gex['put_wall']['cfd_price']:.2f} ({oi_gex['put_wall']['contracts']:,} สัญญา)"
                if oi_gex
                else "โฟกัสระดับสภาพคล่อง BSL/SSL จากโครงสร้างราคา"
            ),
        },
        {
            "role": "SMC Structure Scout",
            "division": "Price Action & Liquidity",
            "tool_source": "tlab-intel · SMC Engine",
            "stance": smc["trend"],
            "summary": (
                f"เทรนด์หลัก {smc['trend']} · ราคาอยู่ที่ {ch['position_pct']}% ของกรอบ Channel ({ch['direction']}) · "
                f"MSS 4-Step: {mss['status_th']} · RSI(14) = {smc['rsi14_now']}"
            ),
        },
        {
            "role": "Session & News Sentinel",
            "division": "Timing & Volatility",
            "tool_source": "tlab-intel · ForexFactory + Clock",
            "stance": "CAUTION" if calendar.get("in_news_blackout") else "CLEAR",
            "summary": (
                f"เวลาไทย {vol_clock['thai_time_now']} ({vol_clock['current_session']}) · "
                f"Top 3 ชั่วโมงวิ่งแรง: {', '.join(vol_clock['top3_hours'])} · "
                + (
                    f"ข่าวแรงถัดไป: {next_news['country']} {next_news['title']} ({next_news['thai_date']} {next_news['thai_time']})"
                    if next_news
                    else "ไม่มีข่าวแรงใกล้เคียง"
                )
            ),
        },
        {
            "role": "Risk Warden (VETO Authority)",
            "division": "TLaB MT5 Risk Firewall",
            "tool_source": "tlab-calc + tlab-guard",
            "stance": "APPROVED" if fw["approved"] else "VETO",
            "summary": (
                f"คำนวณ Deterministic Lot = {plan['sizing']['recommended_lots']} Lots "
                f"(เสี่ยง ${plan['sizing']['actual_risk_usd']:.2f} / SL {plan['sl_pips']} pips · sig:{plan['sizing']['signature']}) · "
                f"สถานะ Firewall: {fw['status']} ({fw['reason']})"
            ),
        },
    ]

    final_verdict = {
        "gate": "NO-TRADE" if not fw["approved"] else conf["gate"],
        "confluence_score": conf["score"],
        "headline": (
            f"VETOED BY RISK WARDEN — ห้ามเปิดออเดอร์ ({fw['reason']})"
            if not fw["approved"]
            else f"BOSS VERDICT [{conf['gate']}] · {plan['side']} {symbol} @ {plan['entry_price']:.2f} (SL {plan['sl_price']:.2f} · TP1 {plan['tp1_price']:.2f} · {plan['rr_tp1']}R)"
        ),
        "rationale": conf["gate_reason_th"],
        "actionable_steps": [
            f"1. เฝ้าโซนเข้า {plan['entry_price']:.2f} ({'Golden Zone FVG+Put Wall' if smc['smc'].get('golden_zone') else 'Structure Zone'})",
            f"2. ตั้ง SL ชัดเจนที่ {plan['sl_price']:.2f} ({plan['sl_pips']} pips) ด้วยขนาด {plan['sizing']['recommended_lots']} Lots",
            f"3. แบ่งปิด TP1 50% ที่ {plan['tp1_price']:.2f} ({plan['rr_tp1']}R) แล้วเลื่อน SL กันหน้าทุน (Auto BE บน MT5 EA)",
            f"4. ปล่อยรัน TP2 สู่ {plan['tp2_price']:.2f} ({plan['rr_tp2']}R)",
        ],
    }

    return {
        "symbol": symbol,
        "timeframe": timeframe,
        "live_price": price,
        "agents": agents,
        "firewall": fw,
        "verdict": final_verdict,
    }
