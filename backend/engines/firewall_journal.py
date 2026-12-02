import csv
import io
import re
from datetime import datetime, timedelta, timezone
from typing import Any
from backend.database import get_conn

PROP_PRESETS: dict[str, dict[str, Any]] = {
    "tlab_v308_live": {
        "name": "TLAB v3.08 Standard ($10K)",
        "account_balance": 10000.0,
        "max_risk_per_trade_pct": 1.0,
        "daily_dd_limit_pct": 3.0,
        "max_dd_limit_pct": 8.0,
        "max_consecutive_losses": 3,
        "news_blackout_minutes": 10,
        "max_gold_spread_points": 80,
    },
    "ftmo_100k": {
        "name": "FTMO $100,000 Challenge",
        "account_balance": 100000.0,
        "max_risk_per_trade_pct": 1.0,
        "daily_dd_limit_pct": 5.0,
        "max_dd_limit_pct": 10.0,
        "max_consecutive_losses": 3,
        "news_blackout_minutes": 5,
        "max_gold_spread_points": 35,
    },
    "fundednext_50k": {
        "name": "FundedNext $50,000 Stellar",
        "account_balance": 50000.0,
        "max_risk_per_trade_pct": 0.8,
        "daily_dd_limit_pct": 5.0,
        "max_dd_limit_pct": 10.0,
        "max_consecutive_losses": 3,
        "news_blackout_minutes": 5,
        "max_gold_spread_points": 30,
    },
    "fivepercenters_20k": {
        "name": "The5ers $20,000 High Stakes",
        "account_balance": 20000.0,
        "max_risk_per_trade_pct": 1.0,
        "daily_dd_limit_pct": 5.0,
        "max_dd_limit_pct": 10.0,
        "max_consecutive_losses": 2,
        "news_blackout_minutes": 3,
        "max_gold_spread_points": 30,
    },
    "personal_10k": {
        "name": "Personal Boss Account $10,000",
        "account_balance": 10000.0,
        "max_risk_per_trade_pct": 1.5,
        "daily_dd_limit_pct": 3.5,
        "max_dd_limit_pct": 12.0,
        "max_consecutive_losses": 3,
        "news_blackout_minutes": 5,
        "max_gold_spread_points": 40,
    },
}


def get_firewall_state(include_private_telemetry: bool = True) -> dict[str, Any]:
    conn = get_conn()
    cfg = dict(conn.execute("SELECT * FROM firewall_config WHERE id = 1").fetchone())
    if include_private_telemetry:
        tel = dict(conn.execute("SELECT * FROM mt5_telemetry WHERE id = 1").fetchone())
        plans = [dict(r) for r in conn.execute("SELECT * FROM mt5_pending_plans ORDER BY id DESC LIMIT 12").fetchall()]
    else:
        # Public / Member-safe view: never leak Boss's real MT5 balance, equity, broker, or pending plans
        bal = float(cfg.get("account_balance") or 10000.0)
        tel = {
            "id": 1,
            "account_id": "MEMBER-PROFILE",
            "broker": "Personal Risk Profile",
            "balance": bal,
            "equity": bal,
            "day_start_equity": bal,
            "peak_equity": bal,
            "floating_pnl": 0.0,
            "open_positions": 0,
            "gold_spread_points": 18.0,
            "consecutive_losses": 0,
            "connected": 0,
            "last_heartbeat": None,
        }
        plans = []
    conn.close()

    day_start = max(1.0, float(tel["day_start_equity"]))
    peak = max(day_start, float(tel["peak_equity"]))
    eq = float(tel["equity"])
    daily_dd_pct = max(0.0, round(((day_start - eq) / day_start) * 100.0, 2))
    max_dd_pct = max(0.0, round(((peak - eq) / peak) * 100.0, 2))

    return {
        "config": cfg,
        "telemetry": tel,
        "is_admin_telemetry": include_private_telemetry,
        "computed": {
            "daily_dd_used_pct": daily_dd_pct,
            "max_dd_used_pct": max_dd_pct,
            "daily_dd_remaining_pct": max(0.0, round(cfg["daily_dd_limit_pct"] - daily_dd_pct, 2)),
            "max_dd_remaining_pct": max(0.0, round(cfg["max_dd_limit_pct"] - max_dd_pct, 2)),
        },
        "presets": PROP_PRESETS,
        "recent_plans": plans,
    }


def evaluate_pretrade_firewall(
    proposed_risk_usd: float,
    in_news_blackout: bool = False,
    current_spread_points: float | None = None,
    simulate_tilt: bool = False,
) -> dict[str, Any]:
    state = get_firewall_state()
    cfg = state["config"]
    tel = state["telemetry"]
    comp = state["computed"]

    bal = max(1.0, float(tel["balance"] or cfg["account_balance"]))
    risk_pct = round((proposed_risk_usd / bal) * 100.0, 2)
    spread = float(current_spread_points if current_spread_points is not None else tel["gold_spread_points"])
    streak = int(cfg["max_consecutive_losses"]) if simulate_tilt else int(tel["consecutive_losses"])
    daily_used = cfg["daily_dd_limit_pct"] if simulate_tilt else comp["daily_dd_used_pct"]
    news_hit = True if simulate_tilt else in_news_blackout

    checks = [
        {
            "id": "risk_per_trade",
            "label": f"Max Risk/Trade ({risk_pct}% / {cfg['max_risk_per_trade_pct']}%)",
            "passed": risk_pct <= cfg["max_risk_per_trade_pct"] * 1.05,
            "detail": "OK" if risk_pct <= cfg["max_risk_per_trade_pct"] * 1.05 else f"Over-lot! เสี่ยง {risk_pct}% เกินเพดาน",
        },
        {
            "id": "daily_dd",
            "label": f"Daily DD Guard ({daily_used}% / {cfg['daily_dd_limit_pct']}%)",
            "passed": daily_used < cfg["daily_dd_limit_pct"] * 0.9,
            "detail": "PASS" if daily_used < cfg["daily_dd_limit_pct"] * 0.9 else "ใกล้ชนเพดาน Daily Drawdown!",
        },
        {
            "id": "news_blackout",
            "label": f"News Blackout Shield (±{cfg['news_blackout_minutes']} นาที)",
            "passed": not news_hit,
            "detail": "CLEAR" if not news_hit else "อยู่ในหน้าต่างห้ามเทรดช่วงข่าวแรง!",
        },
        {
            "id": "anti_tilt",
            "label": f"Anti-Tilt Lock (แพ้ติดกัน {streak}/{cfg['max_consecutive_losses']} ไม้)",
            "passed": streak < cfg["max_consecutive_losses"],
            "detail": "SAFE" if streak < cfg["max_consecutive_losses"] else f"LOCKED! แพ้ติดกันครบ {streak} ไม้ — พัก {cfg['auto_lockout_minutes']} นาที",
        },
        {
            "id": "spread_guard",
            "label": f"Gold Spread Guard ({spread:.1f} / {cfg['max_gold_spread_points']} pts)",
            "passed": spread <= cfg["max_gold_spread_points"],
            "detail": "NORMAL" if spread <= cfg["max_gold_spread_points"] else "Spread ถ่างผิดปกติ!",
        },
    ]

    all_passed = all(c["passed"] for c in checks)
    failed_reasons = [c["detail"] for c in checks if not c["passed"]]
    return {
        "approved": all_passed,
        "status": "APPROVED" if all_passed else "BLOCKED",
        "reason": "ผ่านเกราะ TLaB Risk Firewall ครบทั้ง 5 ด่าน" if all_passed else " · ".join(failed_reasons),
        "checks": checks,
    }


def get_journal_analytics(
    symbol_filter: str = "ALL",
    days: int = 90,
    user_id: int | None = None,
    is_admin: bool = False,
) -> dict[str, Any]:
    conn = get_conn()
    if user_id is None:
        # Unauthenticated guests ONLY see public demo rows (user_id = 0), never real user/Boss trades
        rows = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM journal_trades WHERE user_id = 0 AND source = 'demo_seed' ORDER BY closed_at ASC"
            ).fetchall()
        ]
        is_demo = True
    elif is_admin:
        # Admin sees their own trades + any legacy admin/imported trades (excludes other members' private trades)
        rows = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM journal_trades WHERE user_id = ? OR user_id = 0 ORDER BY closed_at ASC",
                (user_id,),
            ).fetchall()
        ]
        is_demo = all(r.get("source") == "demo_seed" for r in rows) if rows else False
    else:
        # Authenticated member sees strictly their own trades
        rows = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM journal_trades WHERE user_id = ? ORDER BY closed_at ASC",
                (user_id,),
            ).fetchall()
        ]
        is_demo = False
    conn.close()

    cutoff = datetime.now(timezone.utc) - timedelta(days=days) if days > 0 else None
    trades = []
    for r in rows:
        if symbol_filter != "ALL" and r["symbol"].upper() != symbol_filter.upper():
            continue
        if cutoff:
            try:
                dt = datetime.fromisoformat(r["closed_at"].replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                if dt < cutoff:
                    continue
            except Exception:
                pass
        trades.append(r)

    total = len(trades)
    wins = [t for t in trades if t["pnl"] > 0]
    losses = [t for t in trades if t["pnl"] <= 0]
    net_pnl = round(sum(t["pnl"] for t in trades), 2)
    gross_win = sum(t["pnl"] for t in wins)
    gross_loss = abs(sum(t["pnl"] for t in losses))
    win_rate = round((len(wins) / total) * 100.0, 1) if total else 0.0
    pf = round(gross_win / max(0.01, gross_loss), 2) if total else 0.0
    avg_r = round(sum(t["r_multiple"] for t in trades) / total, 2) if total else 0.0
    expectancy = round(net_pnl / total, 2) if total else 0.0
    avg_win = round(gross_win / len(wins), 2) if wins else 0.0
    avg_loss = round(-(gross_loss / len(losses)), 2) if losses else 0.0

    # Equity curve, max DD, consecutive streak, daily P&L heatmap
    cum = 0.0
    peak = 0.0
    max_dd = 0.0
    eq_curve = []
    daily_pnl: dict[str, float] = {}
    session_stats: dict[str, dict[str, Any]] = {}

    for t in trades:
        cum += t["pnl"]
        if cum > peak:
            peak = cum
        dd = cum - peak
        if dd < max_dd:
            max_dd = dd
        day_key = t["closed_at"][:10]
        daily_pnl[day_key] = round(daily_pnl.get(day_key, 0.0) + t["pnl"], 2)
        eq_curve.append({
            "date": day_key,
            "ticket": t["ticket"],
            "equity_pnl": round(cum, 2),
            "drawdown": round(dd, 2),
            "followed_plan": bool(t["followed_plan"]),
        })
        sess = t.get("session") or "NY"
        if sess not in session_stats:
            session_stats[sess] = {"session": sess, "trades": 0, "wins": 0, "pnl": 0.0}
        session_stats[sess]["trades"] += 1
        session_stats[sess]["wins"] += 1 if t["pnl"] > 0 else 0
        session_stats[sess]["pnl"] = round(session_stats[sess]["pnl"] + t["pnl"], 2)

    # Current streak
    streak_type = "NONE"
    streak_count = 0
    for t in reversed(trades):
        cur = "WIN" if t["pnl"] > 0 else "LOSS"
        if streak_type == "NONE":
            streak_type = cur
            streak_count = 1
        elif cur == streak_type:
            streak_count += 1
        else:
            break

    # TLaB Tilt Forensics (Discipline & Anti-Tilt Guard)
    plan_trades = [t for t in trades if t["followed_plan"] == 1]
    tilt_trades = [t for t in trades if t["followed_plan"] == 0]
    median_risk = sorted([t["risk_usd"] for t in trades])[len(trades) // 2] if trades else 100.0
    overlot_trades = [t for t in trades if t["risk_usd"] > median_risk * 1.8]
    pnl_if_disciplined = round(sum(t["pnl"] for t in plan_trades), 2)
    money_lost_to_tilt = round(abs(sum(t["pnl"] for t in tilt_trades if t["pnl"] < 0)), 2)

    forensics = {
        "has_tilt_warning": len(tilt_trades) > 0 or len(overlot_trades) > 0,
        "tilt_trades_count": len(tilt_trades),
        "overlot_violations_count": len(overlot_trades),
        "actual_net_pnl": net_pnl,
        "disciplined_net_pnl": pnl_if_disciplined,
        "money_saved_with_firewall": money_lost_to_tilt,
        "diagnosis_th": (
            f"ตรวจพบ {len(tilt_trades)} ไม้นอกแผน / {len(overlot_trades)} ไม้ Over-lot เกิน 1.8× ค่าเฉลี่ย! "
            f"หากเปิด TLaB Risk Firewall คุณจะประหยัดเงินได้ +${money_lost_to_tilt:,.2f} (กำไรสุทธิจะพุ่งเป็น ${pnl_if_disciplined:,.2f})"
            if (tilt_trades or overlot_trades)
            else "วินัยการคุมความเสี่ยงยอดเยี่ยม! ไม่พบการ Over-lot หรือ Revenge Trade ในช่วงนี้"
        ),
    }

    return {
        "is_demo": is_demo,
        "kpis": {
            "total_trades": total,
            "wins": len(wins),
            "losses": len(losses),
            "net_pnl": net_pnl,
            "win_rate_pct": win_rate,
            "profit_factor": pf,
            "avg_r": avg_r,
            "expectancy_usd": expectancy,
            "avg_win_usd": avg_win,
            "avg_loss_usd": avg_loss,
            "max_drawdown_usd": round(max_dd, 2),
            "streak_type": streak_type,
            "streak_count": streak_count,
        },
        "forensics": forensics,
        "equity_curve": eq_curve,
        "daily_calendar": [{"date": k, "pnl": v} for k, v in sorted(daily_pnl.items())],
        "session_breakdown": list(session_stats.values()),
        "trades": list(reversed(trades))[:60],
    }


def import_mt5_report_text(content: str, user_id: int = 0) -> dict[str, Any]:
    """
    Parses standard MT5 CSV export (Symbol, Type, Volume, Price, S/L, T/P, Profit)
    or MT5 HTML Statement rows and saves directly into SQLite journal_trades.
    """
    imported = 0
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_conn()

    # Try CSV first
    if "," in content and "<table" not in content.lower():
        reader = csv.DictReader(io.StringIO(content.strip()))
        for idx, row in enumerate(reader):
            norm = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
            sym = norm.get("symbol") or norm.get("pair") or "XAUUSD"
            side = (norm.get("type") or norm.get("side") or "BUY").upper()
            if side not in ("BUY", "SELL"):
                continue
            try:
                lots = float(norm.get("volume") or norm.get("lots") or 0.1)
                entry = float(norm.get("entry") or norm.get("price") or norm.get("open price") or 0)
                exit_p = float(norm.get("exit") or norm.get("close price") or entry)
                pnl = float(norm.get("profit") or norm.get("pnl") or 0)
            except ValueError:
                continue
            risk_est = max(50.0, abs(pnl) if pnl < 0 else lots * 500.0)
            r_mult = round(pnl / max(1.0, risk_est), 2)
            followed = 0 if abs(pnl) > 2000 and pnl < 0 else 1
            conn.execute(
                """
                INSERT INTO journal_trades (
                    user_id, ticket, symbol, side, lots, entry_price, exit_price, pnl, r_multiple,
                    risk_usd, session, setup_tag, followed_plan, notes, source, opened_at, closed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    norm.get("ticket") or f"MT5-{idx+1}",
                    sym.upper(),
                    side,
                    lots,
                    entry,
                    exit_p,
                    pnl,
                    r_mult,
                    risk_est,
                    norm.get("session") or "NY",
                    norm.get("setup") or "MT5 Import",
                    followed,
                    "Imported from MT5 CSV",
                    "mt5_csv",
                    norm.get("opened_at") or now_iso,
                    norm.get("closed_at") or now_iso,
                ),
            )
            imported += 1
    else:
        # Lightweight MT5 HTML statement table parser
        rows = re.findall(r"<tr[^>]*>(.*?)</tr>", content, flags=re.I | re.S)
        for idx, tr in enumerate(rows):
            cells = [re.sub(r"<[^>]+>", "", c).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, flags=re.I | re.S)]
            if len(cells) >= 10 and cells[2].lower() in ("buy", "sell"):
                try:
                    ticket = cells[0]
                    side = cells[2].upper()
                    lots = float(cells[3].split("/")[0])
                    sym = cells[4].upper()
                    entry = float(cells[5])
                    pnl = float(cells[-1].replace(" ", ""))
                except Exception:
                    continue
                risk_est = max(50.0, abs(pnl) if pnl < 0 else lots * 500.0)
                conn.execute(
                    """
                    INSERT INTO journal_trades (
                        user_id, ticket, symbol, side, lots, entry_price, exit_price, pnl, r_multiple,
                        risk_usd, session, setup_tag, followed_plan, notes, source, opened_at, closed_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (user_id, ticket, sym, side, lots, entry, entry, pnl, round(pnl / risk_est, 2), risk_est, "NY", "MT5 HTML", 1 if pnl > -1500 else 0, "Imported from MT5 HTML", "mt5_html", now_iso, now_iso),
                )
                imported += 1

    conn.commit()
    conn.close()
    return {"imported": imported, "message": f"นำเข้าประวัติเทรดจาก MT5 สำเร็จ {imported} รายการ"}
