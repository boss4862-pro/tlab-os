import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.config import BASE_DIR, settings
from backend.database import get_conn, get_setting, init_db, set_setting
from backend.connectors.market_data import (
    compute_cross_market,
    compute_gold_session_intel,
    compute_thai_volatility_clock,
    fetch_candles,
    fetch_cftc_cot,
    fetch_economic_calendar,
    fetch_global_macro_spot,
    fetch_live_quotes,
)
from backend.connectors.cme_oi_gex import build_cme_oi_gex
from backend.connectors.telegram_notifier import get_telegram_credentials, send_telegram_alert
from backend.engines.smc_engine import analyze_smc_and_confluence
from backend.engines.calc_engine import calculate_kelly_ev, calculate_position_size, run_monte_carlo
from backend.engines.backtest_circuit import CIRCUIT_PRESETS, run_circuit_backtest
from backend.engines.firewall_journal import (
    PROP_PRESETS,
    evaluate_pretrade_firewall,
    get_firewall_state,
    get_journal_analytics,
    import_mt5_report_text,
)
from backend.engines.war_room import build_boss_war_room

init_db()

app = FastAPI(
    title="Trade Like a Boss (TLaB OS) API",
    version=settings.version,
    description="Institutional Gold & Multi-Market Decision, CME OI/GEX, Deterministic Quant, MT5 Risk Firewall & MCP Platform",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================================================
# REQUEST MODELS
# =========================================================
class CalcPositionReq(BaseModel):
    account_balance: float = 10000.0
    risk_pct: float = 1.0
    sl_pips: float = 150.0
    symbol: str = "XAUUSD"
    entry_price: float = 3650.0
    leverage: float = 100.0


class CalcKellyReq(BaseModel):
    win_rate_pct: float = 58.0
    reward_risk: float = 2.0
    risk_pct: float = 1.0


class MonteCarloReq(BaseModel):
    account_balance: float = 10000.0
    risk_pct: float = 1.0
    win_rate_pct: float = 58.0
    reward_risk: float = 2.0
    num_trades: int = 50
    num_runs: int = 500
    ruin_dd_pct: float = 10.0


class BacktestReq(BaseModel):
    symbol: str = "XAUUSD"
    timeframe: str = "M15"
    preset_id: str = "london_sweep_fvg"
    custom_prompt: str = ""
    initial_capital: float = 10000.0
    risk_pct: float = 1.0
    tp_rr_override: float | None = None


class DeployAgentReq(BaseModel):
    name: str
    symbol: str = "XAUUSD"
    timeframe: str = "M15"
    nodes: list[str]
    win_rate: float = 0.0
    profit_factor: float = 0.0
    telegram_enabled: bool = True


class FirewallConfigReq(BaseModel):
    preset: str = "ftmo_100k"
    account_balance: float | None = None
    max_risk_per_trade_pct: float | None = None
    daily_dd_limit_pct: float | None = None
    max_dd_limit_pct: float | None = None
    max_consecutive_losses: int | None = None
    news_blackout_minutes: int | None = None
    max_gold_spread_points: int | None = None


class QueueMt5PlanReq(BaseModel):
    symbol: str = "XAUUSD"
    order_type: str = "BUY LIMIT"
    entry_price: float
    sl_price: float
    tp1_price: float
    tp2_price: float = 0.0
    lots: float
    risk_usd: float
    confluence_score: int = 80
    simulate_tilt: bool = False
    notify_telegram: bool = True


class Mt5HeartbeatReq(BaseModel):
    token: str
    account_id: str = "TLAB-MT5"
    broker: str = "MetaTrader 5"
    balance: float
    equity: float
    day_start_equity: float | None = None
    floating_pnl: float = 0.0
    open_positions: int = 0
    gold_spread_points: float = 18.0
    consecutive_losses: int = 0


class NewTradeReq(BaseModel):
    symbol: str = "XAUUSD"
    side: str = "BUY"
    lots: float = 0.1
    entry_price: float
    exit_price: float
    sl_price: float = 0.0
    tp_price: float = 0.0
    pnl: float
    risk_usd: float = 100.0
    session: str = "NY"
    setup_tag: str = "Golden Zone"
    followed_plan: bool = True
    notes: str = ""


class CommunityPostReq(BaseModel):
    author: str = "Boss Trader"
    symbol: str = "XAUUSD"
    style_tag: str = "OI + SMC"
    bias: str = "BULLISH"
    title: str
    body: str
    entry_zone: str = ""
    invalidation: str = ""
    target_zone: str = ""


class IntegrationSaveReq(BaseModel):
    telegram_bot_token: str | None = None
    telegram_chat_id: str | None = None
    mt5_bridge_token: str | None = None


class TelegramTestReq(BaseModel):
    message: str = "🔥 <b>Trade Like a Boss (TLaB OS)</b> เชื่อมต่อ Telegram สำเร็จแล้ว! พร้อมส่งแจ้งเตือน CME OI/GEX + Golden Zone + MT5 Firewall"


# =========================================================
# HEALTH & LIVE TELEMETRY
# =========================================================
@app.get("/api/health")
async def health() -> dict[str, Any]:
    quotes = await fetch_live_quotes()
    tg_token, tg_chat = get_telegram_credentials()
    fw = get_firewall_state()
    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.version,
        "connectors": {
            "swissquote_bbo": quotes["XAUUSD"]["source"],
            "cftc_cot": "Official Socrata API (Live)",
            "forexfactory_calendar": "Official JSON Feed (Live)",
            "cme_oi_gex": "Black-Scholes Live-Anchored" + (" + CME Key" if settings.cme_api_key else ""),
            "telegram_bot": "Configured" if (tg_token and tg_chat) else "Ready (Add Token)",
            "mt5_ea_bridge": "Connected" if fw["telemetry"]["connected"] else "Ready (Waiting EA Heartbeat)",
            "mcp_server": "Active (4 Tool Domains: intel, calc, backtest, guard)",
        },
        "quotes": quotes,
    }


@app.get("/api/quotes")
async def api_quotes() -> dict[str, Any]:
    return await fetch_live_quotes()


# =========================================================
# CORE TERMINAL: CHART + SMC + CME OI/GEX + CONFLUENCE
# =========================================================
@app.get("/api/terminal")
async def api_terminal(
    symbol: str = Query("XAUUSD"),
    timeframe: str = Query("M15"),
    expiry_mode: str = Query("all"),
    balance: float = Query(10000.0),
    risk_pct: float = Query(1.0),
    broker_offset: float = Query(0.0),
) -> dict[str, Any]:
    sym = symbol.upper().replace("/", "")
    tf = timeframe.upper()

    market, cot, calendar, vol_clock, global_macro = await asyncio.gather(
        fetch_candles(sym, tf, limit=160),
        fetch_cftc_cot(),
        fetch_economic_calendar(),
        compute_thai_volatility_clock(sym),
        fetch_global_macro_spot(),
    )

    # Apply optional user MT5 broker offset cleanly on a copy so cache stays untouched
    if sym == "XAUUSD" and abs(broker_offset) > 1e-6:
        candles = [
            {
                **c,
                "open": round(c["open"] + broker_offset, 2),
                "high": round(c["high"] + broker_offset, 2),
                "low": round(c["low"] + broker_offset, 2),
                "close": round(c["close"] + broker_offset, 2),
            }
            for c in market["candles"]
        ]
        spot_adjusted = round(market["price"] + broker_offset, 2)
        market = {**market, "price": spot_adjusted, "candles": candles}
    else:
        candles = market["candles"]
        spot_adjusted = market["price"]

    recent_ranges = [c["high"] - c["low"] for c in candles[-14:]]
    atr_est = sum(recent_ranges) / max(1, len(recent_ranges))

    # Always compute exact Real Basis = COMEX:GC1! - Spot_Adjusted
    futures_gc = global_macro.get("futures_gc")
    real_basis = round(futures_gc - spot_adjusted, 2) if (sym == "XAUUSD" and futures_gc) else global_macro.get("real_basis")
    gm_payload = {**global_macro, "real_basis": real_basis} if real_basis is not None else global_macro

    oi_gex = build_cme_oi_gex(spot_adjusted, atr_est, expiry_mode=expiry_mode, real_basis_override=real_basis) if sym == "XAUUSD" else None
    session_intel = compute_gold_session_intel(candles)
    smc = analyze_smc_and_confluence(
        candles=candles,
        symbol=sym,
        timeframe=tf,
        oi_gex=oi_gex,
        cot_data=cot,
        calendar_data=calendar,
        vol_clock=vol_clock,
        account_balance=balance,
        risk_pct=risk_pct,
    )
    war_room = build_boss_war_room(sym, tf, market, smc, oi_gex, cot, calendar, vol_clock)

    return {
        "market": market,
        "oi_gex": oi_gex,
        "global_macro": gm_payload,
        "killzone": session_intel["killzone"],
        "adr": session_intel["adr"],
        "asia_range": session_intel["asia_range"],
        "smc": smc,
        "vol_clock": vol_clock,
        "next_high_impact": calendar.get("next_high_impact"),
        "in_news_blackout": calendar.get("in_news_blackout", False),
        "war_room": war_room,
    }


@app.get("/api/macro")
async def api_macro(symbol: str = Query("XAUUSD")) -> dict[str, Any]:
    cross, cot, calendar, vol_clock, global_macro = await asyncio.gather(
        compute_cross_market(),
        fetch_cftc_cot(),
        fetch_economic_calendar(),
        compute_thai_volatility_clock(symbol.upper()),
        fetch_global_macro_spot(),
    )
    return {
        "cross_market": cross,
        "global_macro": global_macro,
        "cot": cot,
        "calendar": calendar,
        "vol_clock": vol_clock,
    }


# =========================================================
# DETERMINISTIC QUANT LAB (tlab-calc)
# =========================================================
@app.post("/api/calc/position")
async def api_calc_position(req: CalcPositionReq) -> dict[str, Any]:
    return calculate_position_size(
        account_balance=req.account_balance,
        risk_pct=req.risk_pct,
        sl_pips=req.sl_pips,
        symbol=req.symbol,
        entry_price=req.entry_price,
        leverage=req.leverage,
    )


@app.post("/api/calc/kelly")
async def api_calc_kelly(req: CalcKellyReq) -> dict[str, Any]:
    return calculate_kelly_ev(req.win_rate_pct, req.reward_risk, req.risk_pct)


@app.post("/api/calc/montecarlo")
async def api_calc_mc(req: MonteCarloReq) -> dict[str, Any]:
    return run_monte_carlo(
        account_balance=req.account_balance,
        risk_pct=req.risk_pct,
        win_rate_pct=req.win_rate_pct,
        reward_risk=req.reward_risk,
        num_trades=req.num_trades,
        num_runs=req.num_runs,
        ruin_dd_pct=req.ruin_dd_pct,
    )


# =========================================================
# VISUAL STRATEGY CIRCUIT BACKTESTER & 24/7 AGENTS
# =========================================================
@app.get("/api/backtest/presets")
async def api_bt_presets() -> dict[str, Any]:
    return {"presets": list(CIRCUIT_PRESETS.values())}


@app.post("/api/backtest/run")
async def api_bt_run(req: BacktestReq) -> dict[str, Any]:
    data = await fetch_candles(req.symbol.upper(), req.timeframe.upper(), limit=200)
    return run_circuit_backtest(
        candles=data["candles"],
        preset_id=req.preset_id,
        custom_prompt=req.custom_prompt,
        initial_capital=req.initial_capital,
        risk_pct=req.risk_pct,
        tp_rr_override=req.tp_rr_override,
    )


@app.get("/api/agents")
async def api_list_agents() -> dict[str, Any]:
    conn = get_conn()
    rows = [dict(r) for r in conn.execute("SELECT * FROM deployed_agents ORDER BY id DESC").fetchall()]
    conn.close()
    for r in rows:
        try:
            r["nodes"] = json.loads(r["nodes_json"])
        except Exception:
            r["nodes"] = []
    return {"agents": rows}


@app.post("/api/agents/deploy")
async def api_deploy_agent(req: DeployAgentReq) -> dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_conn()
    cur = conn.execute(
        """
        INSERT INTO deployed_agents (
            name, symbol, timeframe, nodes_json, win_rate, profit_factor, active, telegram_enabled, last_signal, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
        """,
        (
            req.name,
            req.symbol.upper(),
            req.timeframe.upper(),
            json.dumps(req.nodes),
            req.win_rate,
            req.profit_factor,
            1 if req.telegram_enabled else 0,
            "Armed & scanning live candles every 60s",
            now_iso,
        ),
    )
    agent_id = cur.lastrowid
    conn.commit()
    conn.close()

    tg_res = None
    if req.telegram_enabled:
        tg_res = await send_telegram_alert(
            f"🤖 <b>TLaB 24/7 Agent Deployed</b>\n"
            f"ชื่อ: {req.name}\nสินทรัพย์: {req.symbol} ({req.timeframe})\n"
            f"WR: {req.win_rate}% · PF: {req.profit_factor}"
        )
    return {"ok": True, "id": agent_id, "telegram": tg_res}


@app.delete("/api/agents/{agent_id}")
async def api_delete_agent(agent_id: int) -> dict[str, Any]:
    conn = get_conn()
    conn.execute("DELETE FROM deployed_agents WHERE id = ?", (agent_id,))
    conn.commit()
    conn.close()
    return {"ok": True, "deleted_id": agent_id}


# =========================================================
# MT5 RISK FIREWALL, PROP-FIRM GUARDIAN & JOURNAL FORENSICS
# =========================================================
@app.get("/api/firewall")
async def api_get_firewall() -> dict[str, Any]:
    return get_firewall_state()


@app.post("/api/firewall/config")
async def api_update_firewall(req: FirewallConfigReq) -> dict[str, Any]:
    preset_defaults = PROP_PRESETS.get(req.preset, PROP_PRESETS["ftmo_100k"])
    conn = get_conn()
    bal = req.account_balance if req.account_balance is not None else preset_defaults["account_balance"]
    conn.execute(
        """
        UPDATE firewall_config SET
            preset = ?,
            account_balance = ?,
            max_risk_per_trade_pct = ?,
            daily_dd_limit_pct = ?,
            max_dd_limit_pct = ?,
            max_consecutive_losses = ?,
            news_blackout_minutes = ?,
            max_gold_spread_points = ?
        WHERE id = 1
        """,
        (
            req.preset,
            bal,
            req.max_risk_per_trade_pct if req.max_risk_per_trade_pct is not None else preset_defaults["max_risk_per_trade_pct"],
            req.daily_dd_limit_pct if req.daily_dd_limit_pct is not None else preset_defaults["daily_dd_limit_pct"],
            req.max_dd_limit_pct if req.max_dd_limit_pct is not None else preset_defaults["max_dd_limit_pct"],
            req.max_consecutive_losses if req.max_consecutive_losses is not None else preset_defaults["max_consecutive_losses"],
            req.news_blackout_minutes if req.news_blackout_minutes is not None else preset_defaults["news_blackout_minutes"],
            req.max_gold_spread_points if req.max_gold_spread_points is not None else preset_defaults["max_gold_spread_points"],
        ),
    )
    conn.execute("UPDATE mt5_telemetry SET balance = ?, equity = ?, day_start_equity = ?, peak_equity = ? WHERE id = 1", (bal, bal * 1.012, bal, bal * 1.018))
    conn.commit()
    conn.close()
    return get_firewall_state()


@app.post("/api/mt5/queue-plan")
async def api_queue_mt5_plan(req: QueueMt5PlanReq) -> dict[str, Any]:
    cal = await fetch_economic_calendar()
    quotes = await fetch_live_quotes()
    spread = quotes.get(req.symbol.upper(), {}).get("spread_points", 18.0)

    fw = evaluate_pretrade_firewall(
        proposed_risk_usd=req.risk_usd,
        in_news_blackout=cal.get("in_news_blackout", False),
        current_spread_points=spread,
        simulate_tilt=req.simulate_tilt,
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    status = "QUEUED_FOR_MT5" if fw["approved"] else "BLOCKED_BY_FIREWALL"
    conn = get_conn()
    cur = conn.execute(
        """
        INSERT INTO mt5_pending_plans (
            symbol, order_type, entry_price, sl_price, tp1_price, tp2_price,
            lots, risk_usd, confluence_score, firewall_status, firewall_reason, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            req.symbol.upper(),
            req.order_type,
            req.entry_price,
            req.sl_price,
            req.tp1_price,
            req.tp2_price,
            req.lots,
            req.risk_usd,
            req.confluence_score,
            fw["status"],
            fw["reason"],
            status,
            now_iso,
        ),
    )
    plan_id = cur.lastrowid
    conn.commit()
    conn.close()

    tg_res = None
    if req.notify_telegram:
        emoji = "✅" if fw["approved"] else "⛔"
        tg_res = await send_telegram_alert(
            f"{emoji} <b>TLaB MT5 Plan #{plan_id} ({status})</b>\n"
            f"{req.order_type} <b>{req.symbol}</b> · {req.lots} Lots\n"
            f"Entry: {req.entry_price} | SL: {req.sl_price} | TP1: {req.tp1_price}\n"
            f"Firewall: {fw['reason']}"
        )

    return {"id": plan_id, "status": status, "firewall": fw, "telegram": tg_res}


@app.post("/api/mt5/heartbeat")
async def api_mt5_heartbeat(req: Mt5HeartbeatReq) -> dict[str, Any]:
    expected = get_setting("mt5_bridge_token", settings.mt5_bridge_token)
    if req.token != expected:
        raise HTTPException(status_code=401, detail="Invalid MT5 bridge token")
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_conn()
    prev = dict(conn.execute("SELECT * FROM mt5_telemetry WHERE id = 1").fetchone())
    peak = max(float(prev["peak_equity"]), req.equity)
    day_start = req.day_start_equity if req.day_start_equity else float(prev["day_start_equity"])
    conn.execute(
        """
        UPDATE mt5_telemetry SET
            account_id = ?, broker = ?, balance = ?, equity = ?,
            day_start_equity = ?, peak_equity = ?, floating_pnl = ?,
            open_positions = ?, gold_spread_points = ?, consecutive_losses = ?,
            connected = 1, last_heartbeat = ?
        WHERE id = 1
        """,
        (
            req.account_id, req.broker, req.balance, req.equity,
            day_start, peak, req.floating_pnl, req.open_positions,
            req.gold_spread_points, req.consecutive_losses, now_iso,
        ),
    )
    queued = [dict(r) for r in conn.execute("SELECT * FROM mt5_pending_plans WHERE status = 'QUEUED_FOR_MT5' ORDER BY id ASC").fetchall()]
    conn.commit()
    conn.close()
    return {"ok": True, "queued_plans": queued}


@app.post("/api/mt5/ack-plan/{plan_id}")
async def api_mt5_ack_plan(plan_id: int, token: str = Query(...), status: str = Query("EXECUTED")) -> dict[str, Any]:
    expected = get_setting("mt5_bridge_token", settings.mt5_bridge_token)
    if token != expected:
        raise HTTPException(status_code=401, detail="Invalid MT5 bridge token")
    conn = get_conn()
    conn.execute("UPDATE mt5_pending_plans SET status = ? WHERE id = ?", (status, plan_id))
    conn.commit()
    conn.close()
    return {"ok": True, "plan_id": plan_id, "status": status}


# =========================================================
# TRADING JOURNAL + MT5 IMPORT
# =========================================================
@app.get("/api/journal")
async def api_journal(symbol: str = Query("ALL"), days: int = Query(90)) -> dict[str, Any]:
    return get_journal_analytics(symbol_filter=symbol, days=days)


@app.post("/api/journal/trade")
async def api_add_trade(req: NewTradeReq) -> dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    r_mult = round(req.pnl / max(1.0, req.risk_usd), 2)
    conn = get_conn()
    cur = conn.execute(
        """
        INSERT INTO journal_trades (
            ticket, symbol, side, lots, entry_price, exit_price, sl_price, tp_price,
            pnl, r_multiple, risk_usd, session, setup_tag, followed_plan, notes, source, opened_at, closed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)
        """,
        (
            f"MAN-{int(datetime.now().timestamp())%100000}",
            req.symbol.upper(),
            req.side.upper(),
            req.lots,
            req.entry_price,
            req.exit_price,
            req.sl_price,
            req.tp_price,
            req.pnl,
            r_mult,
            req.risk_usd,
            req.session,
            req.setup_tag,
            1 if req.followed_plan else 0,
            req.notes,
            now_iso,
            now_iso,
        ),
    )
    tid = cur.lastrowid
    conn.commit()
    conn.close()
    return {"ok": True, "id": tid}


@app.post("/api/journal/import-mt5")
async def api_import_mt5(file: UploadFile = File(...)) -> dict[str, Any]:
    raw = await file.read()
    text = raw.decode("utf-8", errors="ignore")
    return import_mt5_report_text(text)


@app.delete("/api/journal/trade/{trade_id}")
async def api_delete_trade(trade_id: int) -> dict[str, Any]:
    conn = get_conn()
    conn.execute("DELETE FROM journal_trades WHERE id = ?", (trade_id,))
    conn.commit()
    conn.close()
    return {"ok": True, "deleted_id": trade_id}


@app.post("/api/journal/reset")
async def api_reset_journal() -> dict[str, Any]:
    conn = get_conn()
    conn.execute("DELETE FROM journal_trades")
    conn.commit()
    conn.close()
    return {"ok": True, "message": "ล้างประวัติตัวอย่างเรียบร้อย พร้อมบันทึกพอร์ตจริงแล้ว"}


# =========================================================
# BOSS DESK COMMUNITY STRATEGY BOARD
# =========================================================
@app.get("/api/community")
async def api_community(symbol: str = Query("ALL")) -> dict[str, Any]:
    conn = get_conn()
    if symbol != "ALL":
        rows = [dict(r) for r in conn.execute("SELECT * FROM community_posts WHERE symbol = ? ORDER BY id DESC", (symbol.upper(),)).fetchall()]
    else:
        rows = [dict(r) for r in conn.execute("SELECT * FROM community_posts ORDER BY id DESC").fetchall()]
    conn.close()
    return {"posts": rows}


@app.post("/api/community")
async def api_create_post(req: CommunityPostReq) -> dict[str, Any]:
    if len(req.title.strip()) < 4 or len(req.body.strip()) < 8:
        raise HTTPException(status_code=400, detail="หัวข้อและเนื้อหาต้องชัดเจน (ระบบ Moderation กันโพสต์ขยะ)")
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_conn()
    cur = conn.execute(
        """
        INSERT INTO community_posts (
            author, role_badge, symbol, style_tag, bias, title, body,
            entry_zone, invalidation, target_zone, likes, created_at
        ) VALUES (?, 'Member', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (
            req.author.strip() or "Boss Trader",
            req.symbol.upper(),
            req.style_tag,
            req.bias.upper(),
            req.title.strip(),
            req.body.strip(),
            req.entry_zone.strip(),
            req.invalidation.strip(),
            req.target_zone.strip(),
            now_iso,
        ),
    )
    pid = cur.lastrowid
    conn.commit()
    conn.close()
    return {"ok": True, "id": pid}


@app.post("/api/community/{post_id}/like")
async def api_like_post(post_id: int) -> dict[str, Any]:
    conn = get_conn()
    conn.execute("UPDATE community_posts SET likes = likes + 1 WHERE id = ?", (post_id,))
    row = conn.execute("SELECT likes FROM community_posts WHERE id = ?", (post_id,)).fetchone()
    conn.commit()
    conn.close()
    return {"ok": True, "likes": row["likes"] if row else 0}


# =========================================================
# INTEGRATIONS & MCP CONNECTOR HUB
# =========================================================
@app.get("/api/integrations")
async def api_get_integrations() -> dict[str, Any]:
    tg_token, tg_chat = get_telegram_credentials()
    mt5_token = get_setting("mt5_bridge_token", settings.mt5_bridge_token)
    mcp_path = str(BASE_DIR / "mcp_server" / "tlab_mcp_server.py")
    venv_py = str(BASE_DIR / ".venv" / "bin" / "python")

    return {
        "telegram": {
            "configured": bool(tg_token and tg_chat),
            "chat_id": tg_chat,
            "bot_token_masked": (tg_token[:8] + "..." + tg_token[-4:]) if len(tg_token) > 12 else "",
        },
        "mt5_bridge": {
            "endpoint_heartbeat": "http://localhost:8000/api/mt5/heartbeat",
            "token": mt5_token,
            "ea_file": str(BASE_DIR / "mt5_ea" / "TLaB_OS_Bridge_EA.mq5"),
        },
        "mcp_hub": {
            "server_script": mcp_path,
            "claude_desktop_config": {
                "mcpServers": {
                    "tlab-os": {
                        "command": venv_py,
                        "args": [mcp_path],
                        "env": {"TLAB_API_BASE": "http://127.0.0.1:8000"},
                    }
                }
            },
            "tools": [
                {"name": "tlab_get_market_confluence", "domain": "tlab-intel", "desc": "ดึง Confluence Score 0-100, Boss Gate, SMC OB/FVG, Channel, MSS 4-Step"},
                {"name": "tlab_get_cme_oi_gex", "domain": "tlab-intel", "desc": "ดึงกำแพง CME Call/Put OI, Gamma Flip, Max Pain, ±1SD และ Dealer Regime"},
                {"name": "tlab_get_cftc_cot_and_news", "domain": "tlab-intel", "desc": "ดึงข้อมูล CFTC COT เจ้า vs เม่า และปฏิทินข่าวแรง + Gold Post-News Playbook"},
                {"name": "tlab_calculate_position_size", "domain": "tlab-calc", "desc": "คำนวณ Exact Lot Size, Margin และ Risk แบบ Deterministic พร้อม HMAC Signature"},
                {"name": "tlab_run_monte_carlo", "domain": "tlab-calc", "desc": "จำลอง Monte Carlo 500–2,000 รอบ คำนวณ Median Equity และโอกาสชน Drawdown"},
                {"name": "tlab_run_strategy_circuit", "domain": "tlab-backtest", "desc": "แปลงกฎภาษาไทย/อังกฤษเป็น Strategy Circuit แล้วรัน Backtest บนข้อมูลจริง"},
                {"name": "tlab_check_mt5_firewall", "domain": "tlab-guard", "desc": "ตรวจ 5 ด่าน Risk Firewall & Prop-Firm Guardian ก่อนส่งออเดอร์เข้า MT5 EA"},
                {"name": "tlab_analyze_journal_tilt", "domain": "tlab-guard", "desc": "วิเคราะห์ Journal หา Over-lot / Revenge Trade และคำนวณเงินที่ประหยัดได้"},
            ],
        },
    }


@app.post("/api/integrations/save")
async def api_save_integrations(req: IntegrationSaveReq) -> dict[str, Any]:
    if req.telegram_bot_token is not None:
        set_setting("telegram_bot_token", req.telegram_bot_token.strip())
    if req.telegram_chat_id is not None:
        set_setting("telegram_chat_id", req.telegram_chat_id.strip())
    if req.mt5_bridge_token is not None and req.mt5_bridge_token.strip():
        set_setting("mt5_bridge_token", req.mt5_bridge_token.strip())
    return {"ok": True, "message": "บันทึกการตั้งค่าตัวเชื่อมเรียบร้อยแล้ว"}


@app.post("/api/integrations/telegram-test")
async def api_telegram_test(req: TelegramTestReq) -> dict[str, Any]:
    return await send_telegram_alert(req.message)


# =========================================================
# WEBSOCKET LIVE TICKER STREAM
# =========================================================
@app.websocket("/ws/live")
async def ws_live(websocket: WebSocket) -> None:
    await websocket.accept()
    try:
        while True:
            quotes = await fetch_live_quotes()
            await websocket.send_json({"type": "quotes", "data": quotes})
            await asyncio.sleep(0.8)
    except WebSocketDisconnect:
        return
    except Exception:
        return


# =========================================================
# SERVE BUILT REACT FRONTEND (SPA + PWA)
# =========================================================
DIST_DIR = BASE_DIR / "frontend" / "dist"
if DIST_DIR.exists():
    assets_dir = DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        candidate = DIST_DIR / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(str(candidate))
        index = DIST_DIR / "index.html"
        if index.exists():
            return FileResponse(str(index))
        return JSONResponse({"status": "TLaB OS API running (frontend dist not built yet)"})
