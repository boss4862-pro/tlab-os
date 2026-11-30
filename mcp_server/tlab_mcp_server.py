#!/usr/bin/env python3
"""
Trade Like a Boss (TLaB OS) — Official Model Context Protocol (MCP) Server.
Unifies all 4 institutional trading domains into one zero-hallucination MCP server:
  1. tlab-intel    : Live Swissquote/OKX/Kraken market data, CME OI/GEX, SMC/ICT, CFTC COT, ForexFactory Calendar
  2. tlab-calc     : 100% deterministic HMAC-signed Position Sizing, Kelly Criterion, Monte Carlo Risk-of-Ruin
  3. tlab-backtest : Natural-language -> Visual Strategy Circuit compiler & bar-by-bar historical backtester
  4. tlab-guard    : Pre-Trade MT5 Risk Firewall, Prop-Firm Guardian & Journal Tilt Forensics

Run via stdio (Claude Desktop / Cursor / OpenBot):
  /home/antigravity/tlab-os/.venv/bin/python /home/antigravity/tlab-os/mcp_server/tlab_mcp_server.py
"""
import asyncio
import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

try:
    from mcp.server.mcpserver import MCPServer as _MCPServer
except ImportError:
    from mcp.server.fastmcp import FastMCP as _MCPServer

from backend.database import init_db
from backend.connectors.market_data import (
    compute_thai_volatility_clock,
    fetch_candles,
    fetch_cftc_cot,
    fetch_economic_calendar,
    fetch_live_quotes,
)
from backend.connectors.cme_oi_gex import build_cme_oi_gex
from backend.engines.smc_engine import analyze_smc_and_confluence
from backend.engines.calc_engine import calculate_kelly_ev, calculate_position_size, run_monte_carlo
from backend.engines.backtest_circuit import CIRCUIT_PRESETS, run_circuit_backtest
from backend.engines.firewall_journal import evaluate_pretrade_firewall, get_firewall_state, get_journal_analytics
from backend.engines.war_room import build_boss_war_room

init_db()
mcp = _MCPServer("tlab-os")


@mcp.tool()
async def tlab_get_market_confluence(
    symbol: str = "XAUUSD",
    timeframe: str = "M15",
    account_balance: float = 10000.0,
    risk_pct: float = 1.0,
) -> str:
    """
    [tlab-intel] ดึง Boss Confluence Score (0-100), Trade Readiness Gate (GO/WAIT/NO-TRADE),
    โครงสร้าง SMC (OB/FVG/BSL-SSL/4-Step MSS/Channel), แผนเทรด Boss Plan และผลสรุป 11-Agent War Room
    """
    sym = symbol.upper().replace("/", "")
    tf = timeframe.upper()
    market, cot, cal, clock = await asyncio.gather(
        fetch_candles(sym, tf, limit=160),
        fetch_cftc_cot(),
        fetch_economic_calendar(),
        compute_thai_volatility_clock(sym),
    )
    atr_est = sum(c["high"] - c["low"] for c in market["candles"][-14:]) / 14.0
    oi_gex = build_cme_oi_gex(market["price"], atr_est) if sym == "XAUUSD" else None
    smc = analyze_smc_and_confluence(
        candles=market["candles"],
        symbol=sym,
        timeframe=tf,
        oi_gex=oi_gex,
        cot_data=cot,
        calendar_data=cal,
        vol_clock=clock,
        account_balance=account_balance,
        risk_pct=risk_pct,
    )
    war_room = build_boss_war_room(sym, tf, market, smc, oi_gex, cot, cal, clock)
    out = {
        "symbol": sym,
        "timeframe": tf,
        "live_price": market["price"],
        "source": market["source"],
        "confluence": smc["confluence"],
        "channel": smc["channel"],
        "mss": smc["mss"],
        "golden_zone": smc["smc"].get("golden_zone"),
        "boss_plan": smc["boss_plan"],
        "war_room_verdict": war_room["verdict"],
    }
    return json.dumps(out, ensure_ascii=False, indent=2)


@mcp.tool()
async def tlab_get_cme_oi_gex(expiry_mode: str = "all") -> str:
    """
    [tlab-intel] วิเคราะห์กำแพง CME Gold Options Open Interest (Call Wall / Put Wall),
    Gamma Exposure (GEX), Gamma Flip, Max Pain, กรอบ ±1SD และ Futures-CFD Basis สำหรับ XAUUSD
    """
    market = await fetch_candles("XAUUSD", "H1", limit=60)
    atr_est = sum(c["high"] - c["low"] for c in market["candles"][-14:]) / 14.0
    res = build_cme_oi_gex(market["price"], atr_est, expiry_mode=expiry_mode)
    return json.dumps(res, ensure_ascii=False, indent=2)


@mcp.tool()
async def tlab_get_cftc_cot_and_news() -> str:
    """
    [tlab-intel] ดึงข้อมูล Official CFTC COT (เจ้า vs เม่า) และปฏิทินข่าวแรง ForexFactory
    พร้อม Gold Post-News Playbook (สถิติระยะวิ่ง 15m/60m และโอกาส Whipsaw)
    """
    cot, cal, quotes = await asyncio.gather(
        fetch_cftc_cot(),
        fetch_economic_calendar(),
        fetch_live_quotes(),
    )
    return json.dumps({"quotes": quotes, "cot": cot, "calendar": cal}, ensure_ascii=False, indent=2)


@mcp.tool()
def tlab_calculate_position_size(
    account_balance: float,
    risk_pct: float,
    sl_pips: float,
    symbol: str = "XAUUSD",
    entry_price: float = 3650.0,
    leverage: float = 100.0,
) -> str:
    """
    [tlab-calc] คำนวณ Lot Size, Dollar Risk และ Margin แบบ Deterministic 100% พร้อม HMAC Signature
    (ห้าม LLM คำนวณเลขเอง ต้องเรียกเครื่องมือนี้เสมอ)
    """
    res = calculate_position_size(account_balance, risk_pct, sl_pips, symbol, entry_price, leverage)
    return json.dumps(res, ensure_ascii=False, indent=2)


@mcp.tool()
def tlab_run_monte_carlo(
    account_balance: float = 10000.0,
    risk_pct: float = 1.0,
    win_rate_pct: float = 58.0,
    reward_risk: float = 2.0,
    num_trades: int = 50,
    num_runs: int = 500,
    ruin_dd_pct: float = 10.0,
) -> str:
    """
    [tlab-calc] คำนวณ Kelly Criterion, Expectancy (R) และรัน Monte Carlo Simulation
    เพื่อประเมิน Risk-of-Ruin และ Max Drawdown P95
    """
    kelly = calculate_kelly_ev(win_rate_pct, reward_risk, risk_pct)
    mc = run_monte_carlo(account_balance, risk_pct, win_rate_pct, reward_risk, num_trades, num_runs, ruin_dd_pct)
    mc.pop("sample_paths", None)
    return json.dumps({"kelly_ev": kelly, "monte_carlo": mc}, ensure_ascii=False, indent=2)


@mcp.tool()
async def tlab_run_strategy_circuit(
    symbol: str = "XAUUSD",
    timeframe: str = "M15",
    preset_id: str = "london_sweep_fvg",
    custom_prompt: str = "",
    initial_capital: float = 10000.0,
    risk_pct: float = 1.0,
) -> str:
    """
    [tlab-backtest] แปลงกฎเทรดเป็น Visual Strategy Circuit แล้วรัน Deterministic Backtest
    บนแท่งเทียนจริง (รวม Spread) เทียบกับ Buy & Hold
    """
    data = await fetch_candles(symbol.upper(), timeframe.upper(), limit=200)
    res = run_circuit_backtest(
        candles=data["candles"],
        preset_id=preset_id,
        custom_prompt=custom_prompt,
        initial_capital=initial_capital,
        risk_pct=risk_pct,
    )
    res.pop("equity_curve", None)
    return json.dumps(res, ensure_ascii=False, indent=2)


@mcp.tool()
async def tlab_check_mt5_firewall(
    proposed_risk_usd: float,
    symbol: str = "XAUUSD",
    simulate_tilt: bool = False,
) -> str:
    """
    [tlab-guard] ตรวจสอบ 5 ด่าน Pre-Trade MT5 Risk Firewall & Prop-Firm Guardian
    (Max Risk/Trade, Daily DD, News Blackout, Anti-Tilt Streak Lock, Spread Guard)
    """
    cal, quotes = await asyncio.gather(fetch_economic_calendar(), fetch_live_quotes())
    spread = quotes.get(symbol.upper(), {}).get("spread_points", 18.0)
    fw = evaluate_pretrade_firewall(
        proposed_risk_usd=proposed_risk_usd,
        in_news_blackout=cal.get("in_news_blackout", False),
        current_spread_points=spread,
        simulate_tilt=simulate_tilt,
    )
    return json.dumps({"firewall_decision": fw, "account_state": get_firewall_state()["computed"]}, ensure_ascii=False, indent=2)


@mcp.tool()
def tlab_analyze_journal_tilt(symbol: str = "ALL", days: int = 90) -> str:
    """
    [tlab-guard] วิเคราะห์บันทึกการเทรด (Journal Forensics) ตรวจจับ Over-lot / Revenge Trade
    และคำนวณกำไรที่ควรจะได้หากเปิด TLaB Risk Firewall
    """
    j = get_journal_analytics(symbol_filter=symbol, days=days)
    return json.dumps(
        {"kpis": j["kpis"], "forensics": j["forensics"], "session_breakdown": j["session_breakdown"]},
        ensure_ascii=False,
        indent=2,
    )


if __name__ == "__main__":
    mcp.run()
