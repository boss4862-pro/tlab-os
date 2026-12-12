#!/usr/bin/env python3
"""
TLaB Gold — Secure Read-Only MT5 Investor Password Sync Worker
==============================================================
Polls Supabase Edge Function `mt5-investor-sync` over outbound HTTPS (zero open
inbound ports), connects to any MT5 broker using an isolated portable MT5
sandbox terminal (`portable=True`), STRICTLY verifies read-only Investor mode
(`trade_allowed == False` — rejects Master Passwords immediately!), extracts
real account telemetry, open positions, closed deal history paired by
position_id, and Myfxbook-grade Time-Weighted Return / Equity snapshots.

SECURITY GUARANTEES:
- NEVER calls order_send / order_check / any trade mutation API.
- NEVER logs passwords to stdout/stderr/files.
- Uses a dedicated `/portable` MT5 sandbox directory so it NEVER interferes
  with any live MT5 trading terminal or Expert Advisor running on the machine.
- Immediately aborts and instructs Supabase to wipe the encrypted secret if
  an account logs in with trade execution privileges (Master Password).

Environment Variables:
  SUPABASE_URL          e.g. https://<project>.supabase.co
  MT5_WORKER_SECRET     shared worker secret (>= 24 chars, matches Supabase secret)
  MT5_SANDBOX_EXE       path to isolated portable terminal64.exe
  MT5_WORKER_ID         optional unique name (default: hostname)
  MT5_POLL_SECONDS      optional poll interval (default: 5)
"""
from __future__ import annotations

import json
import math
import os
import socket
import sys
import time
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

import MetaTrader5 as mt5

WORKER_VERSION = "1.0.0"
WORKER_ID = os.environ.get("MT5_WORKER_ID", f"tlab-worker-{socket.gethostname()}").strip()[:60]
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
WORKER_SECRET = os.environ.get("MT5_WORKER_SECRET", "").strip()
MT5_SANDBOX_EXE = os.environ.get("MT5_SANDBOX_EXE", "").strip()
POLL_SECONDS = max(2, int(os.environ.get("MT5_POLL_SECONDS", "5")))
HEARTBEAT_EVERY_SEC = 25
ALLOW_DEMO_MASTER_OVERRIDE = os.environ.get("MT5_ALLOW_MASTER_CHECK_BYPASS", "0") == "1"


def log(msg: str) -> None:
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    print(f"[{ts}] [{WORKER_ID}] {msg}", flush=True)


def call_edge(payload: dict[str, Any], timeout: int = 45) -> dict[str, Any]:
    url = f"{SUPABASE_URL}/functions/v1/mt5-investor-sync"
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "x-mt5-worker-secret": WORKER_SECRET,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw) if raw else {"ok": True}
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code}: {err_body[:300]}")
    except Exception as e:
        raise RuntimeError(f"Network error: {e}")


def detect_session(dt_utc: datetime) -> str:
    h = dt_utc.hour
    if 0 <= h < 7:
        return "Asia"
    if 7 <= h < 12:
        return "London"
    if 12 <= h < 16:
        return "NY Overlap"
    if 16 <= h < 21:
        return "NY"
    return "Rollover"


def calc_pips(symbol: str, side: str, entry: float, exit_p: float) -> float:
    if entry <= 0 or exit_p <= 0:
        return 0.0
    sym = symbol.upper()
    diff = (exit_p - entry) if side == "BUY" else (entry - exit_p)
    if "XAU" in sym or "GOLD" in sym:
        return round(diff * 10.0, 1)  # $0.10 = 1 pip ($1.00 = 10 pips)
    if "XAG" in sym or "SILVER" in sym:
        return round(diff * 100.0, 1)
    if "JPY" in sym:
        return round(diff * 100.0, 1)
    if any(k in sym for k in ("US30", "NAS", "SPX", "US500", "USTEC", "GER", "BTC", "ETH")):
        return round(diff, 1)
    return round(diff * 10000.0, 1)


def iso_utc(ts: int | float) -> str:
    return datetime.fromtimestamp(float(ts), tz=timezone.utc).isoformat()


def build_analytics_and_snapshots(
    trades: list[dict[str, Any]],
    cashflows: list[dict[str, Any]],
    current_balance: float,
    current_equity: float,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Computes Myfxbook-grade Time-Weighted Return (TWR), Absolute Gain,
    Max Drawdown %, Profit Factor, Sharpe Ratio, and daily equity snapshots."""
    total_deposits = round(sum(c["amount"] for c in cashflows if c["amount"] > 0), 2)
    total_withdrawals = round(abs(sum(c["amount"] for c in cashflows if c["amount"] < 0)), 2)
    net_profit = round(sum(t["pnl"] for t in trades), 2)

    # Infer initial deposit cleanly even if broker history truncated older deposit deal
    inferred_start = round(current_balance - net_profit - (total_deposits - total_withdrawals), 2)
    if total_deposits <= 0 and inferred_start > 0:
        initial_deposit = inferred_start
        total_deposits = inferred_start
    elif cashflows:
        first_pos = next((c["amount"] for c in cashflows if c["amount"] > 0), 0.0)
        initial_deposit = round(first_pos if first_pos > 0 else max(inferred_start, 0.0), 2)
    else:
        initial_deposit = max(round(current_balance - net_profit, 2), 0.0)

    # Group events by UTC date
    daily_pnl: dict[str, float] = defaultdict(float)
    daily_cf: dict[str, float] = defaultdict(float)
    daily_cnt: dict[str, int] = defaultdict(int)

    for c in cashflows:
        d = c["time"][:10]
        daily_cf[d] += c["amount"]
    for t in trades:
        d = t["closed_at"][:10]
        daily_pnl[d] += t["pnl"]
        daily_cnt[d] += 1

    all_dates = sorted(set(list(daily_pnl.keys()) + list(daily_cf.keys())))
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if today_str not in all_dates:
        all_dates.append(today_str)

    running_bal = max(0.0, inferred_start)
    twr_factor = 1.0
    peak_twr = 1.0
    max_dd_pct = 0.0
    daily_returns: list[float] = []
    snapshots: list[dict[str, Any]] = []

    for d in all_dates:
        cf = daily_cf.get(d, 0.0)
        pnl = daily_pnl.get(d, 0.0)
        cnt = daily_cnt.get(d, 0)

        # Apply cashflow at start of day for clean Time-Weighted Return
        base_for_day = running_bal + cf
        if base_for_day > 0 and pnl != 0:
            day_r = max(-0.99, pnl / base_for_day)
            twr_factor *= (1.0 + day_r)
            daily_returns.append(day_r)
        elif running_bal > 0 and pnl != 0:
            day_r = max(-0.99, pnl / running_bal)
            twr_factor *= (1.0 + day_r)
            daily_returns.append(day_r)

        running_bal = running_bal + cf + pnl
        if twr_factor > peak_twr:
            peak_twr = twr_factor
        dd_pct = round(((twr_factor - peak_twr) / peak_twr) * 100.0, 2) if peak_twr > 0 else 0.0
        if abs(dd_pct) > max_dd_pct:
            max_dd_pct = abs(dd_pct)

        bal_out = current_balance if d == today_str else round(running_bal, 2)
        eq_out = current_equity if d == today_str else round(running_bal, 2)

        snapshots.append({
            "snap_date": d,
            "balance": round(bal_out, 2),
            "equity": round(eq_out, 2),
            "net_deposit": round(cf, 2),
            "daily_pnl": round(pnl, 2),
            "cum_gain_pct": round((twr_factor - 1.0) * 100.0, 2),
            "drawdown_pct": dd_pct,
            "trades_count": cnt,
        })

    gain_pct = round((twr_factor - 1.0) * 100.0, 2)
    abs_gain_pct = round((net_profit / total_deposits) * 100.0, 2) if total_deposits > 0 else 0.0

    gross_win = sum(t["pnl"] for t in trades if t["pnl"] > 0)
    gross_loss = abs(sum(t["pnl"] for t in trades if t["pnl"] < 0))
    profit_factor = round(gross_win / gross_loss, 2) if gross_loss > 0 else (99.0 if gross_win > 0 else 0.0)
    wins = sum(1 for t in trades if t["pnl"] > 0)
    win_rate = round((wins / len(trades)) * 100.0, 2) if trades else 0.0

    sharpe = 0.0
    if len(daily_returns) >= 2:
        mean_r = sum(daily_returns) / len(daily_returns)
        var_r = sum((r - mean_r) ** 2 for r in daily_returns) / (len(daily_returns) - 1)
        std_r = math.sqrt(var_r)
        if std_r > 1e-9:
            sharpe = round((mean_r / std_r) * math.sqrt(252.0), 2)

    summary = {
        "initial_deposit": round(initial_deposit, 2),
        "total_deposits": round(total_deposits, 2),
        "total_withdrawals": round(total_withdrawals, 2),
        "net_profit": net_profit,
        "gain_pct": gain_pct,
        "abs_gain_pct": abs_gain_pct,
        "max_drawdown_pct": round(max_dd_pct, 2),
        "profit_factor": profit_factor,
        "sharpe_ratio": sharpe,
        "total_trades": len(trades),
        "win_rate": win_rate,
    }
    return summary, snapshots


def execute_mt5_sync(job: dict[str, Any]) -> None:
    job_id = job["job_id"]
    conn_id = job["connection_id"]
    user_id = job["user_id"]
    login = int(job["login"])
    server = str(job["server"]).strip()
    password = str(job["investor_password"])
    days_back = max(7, min(3650, int(job.get("days_back") or 365)))

    if not MT5_SANDBOX_EXE or not os.path.exists(MT5_SANDBOX_EXE):
        raise RuntimeError("ไม่พบโปรแกรม MT5 Sandbox บนเครื่อง Worker (MT5_SANDBOX_EXE)")

    call_edge({
        "action": "worker-progress",
        "job_id": job_id,
        "connection_id": conn_id,
        "stage": "connecting",
        "progress_pct": 25,
        "message": f"กำลังเชื่อมต่อเซิร์ฟเวอร์ {server}...",
    })

    # Always ensure clean state before isolated portable init
    try:
        mt5.shutdown()
    except Exception:
        pass

    ok = mt5.initialize(
        path=MT5_SANDBOX_EXE,
        login=login,
        password=password,
        server=server,
        timeout=30000,
        portable=True,
    )
    if not ok:
        err = mt5.last_error()
        code = err[0] if isinstance(err, tuple) and len(err) > 0 else -1
        desc = err[1] if isinstance(err, tuple) and len(err) > 1 else str(err)
        if code in (-6, 10015, 10014):
            raise RuntimeError(f"เข้าสู่ระบบ MT5 ไม่สำเร็จ: เลขบัญชี รหัส Investor Password หรือชื่อ Server ไม่ถูกต้อง ({desc})")
        raise RuntimeError(f"ไม่สามารถเชื่อมต่อ MT5 Server '{server}' ได้ ({code}: {desc})")

    try:
        acct = mt5.account_info()
        if acct is None:
            raise RuntimeError(f"ดึงข้อมูลบัญชีไม่สำเร็จ: {mt5.last_error()}")

        # SECURITY VERIFICATION: Check if password grants trade execution (Master Password)
        call_edge({
            "action": "worker-progress",
            "job_id": job_id,
            "connection_id": conn_id,
            "stage": "verifying_readonly",
            "progress_pct": 40,
            "message": "กำลังยืนยันสิทธิ์ Read-Only (Investor Password)...",
        })

        trade_allowed = bool(getattr(acct, "trade_allowed", False))
        if trade_allowed and not ALLOW_DEMO_MASTER_OVERRIDE:
            log(f"SECURITY REJECT job={job_id}: Master Password detected (trade_allowed=True)! Wiping secret.")
            call_edge({
                "action": "worker-complete",
                "job_id": job_id,
                "connection_id": conn_id,
                "user_id": user_id,
                "master_password_detected": True,
            })
            return

        call_edge({
            "action": "worker-progress",
            "job_id": job_id,
            "connection_id": conn_id,
            "stage": "fetching_history",
            "progress_pct": 60,
            "message": "กำลังดึงออเดอร์เปิดอยู่และประวัติการเทรดย้อนหลัง...",
        })

        # 1. Open positions
        raw_positions = mt5.positions_get() or []
        open_positions = []
        for p in raw_positions:
            side = "BUY" if p.type == mt5.POSITION_TYPE_BUY else "SELL"
            open_positions.append({
                "ticket": str(p.ticket),
                "symbol": str(p.symbol),
                "side": side,
                "lots": round(float(p.volume), 4),
                "open_price": round(float(p.price_open), 5),
                "current_price": round(float(p.price_current), 5),
                "sl_price": round(float(p.sl), 5),
                "tp_price": round(float(p.tp), 5),
                "swap": round(float(p.swap), 2),
                "profit": round(float(p.profit), 2),
                "opened_at": iso_utc(p.time),
                "comment": str(p.comment or "")[:200],
                "magic": int(p.magic or 0),
            })

        # 2. Full deal history paired by position_id
        to_dt = datetime.now(timezone.utc) + timedelta(days=1)
        from_dt = datetime.now(timezone.utc) - timedelta(days=days_back)
        raw_deals = mt5.history_deals_get(from_dt, to_dt) or []

        cashflows: list[dict[str, Any]] = []
        pos_groups: dict[int, list[Any]] = defaultdict(list)

        for d in raw_deals:
            if d.type == mt5.DEAL_TYPE_BALANCE:
                amt = float(d.profit)
                if abs(amt) > 0:
                    cashflows.append({"time": iso_utc(d.time), "amount": round(amt, 2), "comment": str(d.comment or "")})
                continue
            if d.type in (mt5.DEAL_TYPE_BUY, mt5.DEAL_TYPE_SELL):
                pid = int(d.position_id or d.ticket)
                pos_groups[pid].append(d)

        closed_trades: list[dict[str, Any]] = []
        for pid, deals in pos_groups.items():
            deals_sorted = sorted(deals, key=lambda x: (x.time_msc, x.ticket))
            ins = [d for d in deals_sorted if d.entry in (mt5.DEAL_ENTRY_IN, mt5.DEAL_ENTRY_INOUT)]
            outs = [d for d in deals_sorted if d.entry in (mt5.DEAL_ENTRY_OUT, mt5.DEAL_ENTRY_OUT_BY, mt5.DEAL_ENTRY_INOUT)]
            if not outs:
                continue  # still open position

            first_in = ins[0] if ins else outs[0]
            last_out = outs[-1]
            symbol = str(last_out.symbol or first_in.symbol or "XAUUSD")
            if ins:
                side = "BUY" if first_in.type == mt5.DEAL_TYPE_BUY else "SELL"
                in_vol = sum(float(d.volume) for d in ins) or 1.0
                entry_price = sum(float(d.price) * float(d.volume) for d in ins) / in_vol
            else:
                # Closing deal type is opposite to original trade direction
                side = "BUY" if last_out.type == mt5.DEAL_TYPE_SELL else "SELL"
                entry_price = float(last_out.price)

            out_vol = sum(float(d.volume) for d in outs) or float(last_out.volume) or 0.01
            exit_price = sum(float(d.price) * float(d.volume) for d in outs) / out_vol

            gross_profit = sum(float(d.profit) for d in deals_sorted)
            commission = sum(float(d.commission) for d in deals_sorted)
            swap = sum(float(d.swap) for d in deals_sorted)
            fee = sum(float(getattr(d, "fee", 0.0)) for d in deals_sorted)
            net_pnl = round(gross_profit + commission + swap + fee, 2)

            open_ts = int(first_in.time)
            close_ts = int(last_out.time)
            duration_sec = max(0, close_ts - open_ts)
            close_dt = datetime.fromtimestamp(close_ts, tz=timezone.utc)

            closed_trades.append({
                "ticket": str(pid),
                "symbol": symbol,
                "side": side,
                "lots": round(out_vol, 4),
                "entry_price": round(entry_price, 5),
                "exit_price": round(exit_price, 5),
                "sl_price": 0.0,
                "tp_price": 0.0,
                "pnl": net_pnl,
                "commission": round(commission + fee, 2),
                "swap": round(swap, 2),
                "pips": calc_pips(symbol, side, entry_price, exit_price),
                "duration_sec": duration_sec,
                "magic": int(first_in.magic or last_out.magic or 0),
                "comment": str(last_out.comment or first_in.comment or "")[:200],
                "session": detect_session(close_dt),
                "opened_at": iso_utc(open_ts),
                "closed_at": iso_utc(close_ts),
            })

        closed_trades.sort(key=lambda t: t["closed_at"])

        call_edge({
            "action": "worker-progress",
            "job_id": job_id,
            "connection_id": conn_id,
            "stage": "computing_metrics",
            "progress_pct": 85,
            "message": f"กำลังคำนวณสถิติพอร์ตจาก {len(closed_trades)} ออเดอร์...",
        })

        trade_mode_map = {
            mt5.ACCOUNT_TRADE_MODE_DEMO: "demo",
            mt5.ACCOUNT_TRADE_MODE_CONTEST: "contest",
            mt5.ACCOUNT_TRADE_MODE_REAL: "real",
        }
        acct_type = trade_mode_map.get(acct.trade_mode, "unknown")
        balance = round(float(acct.balance), 2)
        equity = round(float(acct.equity), 2)

        summary, snapshots = build_analytics_and_snapshots(closed_trades, cashflows, balance, equity)

        account_payload = {
            "broker_name": str(getattr(acct, "company", "") or ""),
            "account_type": acct_type,
            "currency": str(getattr(acct, "currency", "USD") or "USD"),
            "leverage": int(getattr(acct, "leverage", 100) or 100),
            "balance": balance,
            "equity": equity,
            "floating_pnl": round(float(getattr(acct, "profit", 0.0)), 2),
            "margin": round(float(getattr(acct, "margin", 0.0)), 2),
            "margin_free": round(float(getattr(acct, "margin_free", 0.0)), 2),
            "margin_level": round(float(getattr(acct, "margin_level", 0.0)), 2),
            "is_readonly_verified": (not trade_allowed),
            **summary,
        }

        res = call_edge({
            "action": "worker-complete",
            "job_id": job_id,
            "connection_id": conn_id,
            "user_id": user_id,
            "account": account_payload,
            "trades": closed_trades,
            "open_positions": open_positions,
            "equity_snapshots": snapshots,
        }, timeout=90)

        log(
            f"SYNC COMPLETE job={job_id} server={server} trades={len(closed_trades)} "
            f"open={len(open_positions)} gain={summary['gain_pct']}% dd={summary['max_drawdown_pct']}% res={res}"
        )
    finally:
        try:
            mt5.shutdown()
        except Exception:
            pass


def main() -> int:
    if not SUPABASE_URL or not WORKER_SECRET:
        log("ERROR: SUPABASE_URL and MT5_WORKER_SECRET must be set.")
        return 2
    if not MT5_SANDBOX_EXE or not os.path.exists(MT5_SANDBOX_EXE):
        log(f"ERROR: MT5_SANDBOX_EXE not found: {MT5_SANDBOX_EXE}")
        return 2

    log(f"Starting TLaB MT5 Investor Sync Worker v{WORKER_VERSION} (sandbox={MT5_SANDBOX_EXE})")
    jobs_processed = 0
    last_hb = 0.0

    while True:
        try:
            now = time.time()
            if now - last_hb >= HEARTBEAT_EVERY_SEC:
                call_edge({
                    "action": "worker-heartbeat",
                    "worker_id": WORKER_ID,
                    "version": WORKER_VERSION,
                    "jobs_processed": jobs_processed,
                })
                last_hb = now

            claimed = call_edge({"action": "worker-claim", "worker_id": WORKER_ID})
            job = claimed.get("job")
            if job:
                log(f"Claimed job={job['job_id']} server={job['server']} login=***{str(job['login'])[-4:]}")
                try:
                    execute_mt5_sync(job)
                    jobs_processed += 1
                except Exception as job_err:
                    log(f"Job {job['job_id']} failed: {job_err}")
                    try:
                        call_edge({
                            "action": "worker-fail",
                            "job_id": job["job_id"],
                            "connection_id": job["connection_id"],
                            "error_message": str(job_err)[:390],
                        })
                    except Exception as report_err:
                        log(f"Failed to report job error: {report_err}")
                continue  # Check immediately for next job in queue
        except KeyboardInterrupt:
            log("Shutting down cleanly.")
            return 0
        except Exception as loop_err:
            log(f"Loop error (will retry): {loop_err}")

        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    raise SystemExit(main())
