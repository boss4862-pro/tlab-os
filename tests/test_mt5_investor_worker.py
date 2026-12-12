"""Unit tests for MT5 Investor Sync Worker analytics & security invariants."""
from __future__ import annotations

import importlib.util
import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKER_PATH = ROOT / "scripts" / "mt5_investor_worker.py"


def _load_worker_module():
    # Stub MetaTrader5 on Linux CI so analytics & security checks run anywhere
    if "MetaTrader5" not in sys.modules:
        stub = types.ModuleType("MetaTrader5")
        stub.POSITION_TYPE_BUY = 0
        stub.DEAL_TYPE_BALANCE = 2
        stub.DEAL_TYPE_BUY = 0
        stub.DEAL_TYPE_SELL = 1
        stub.DEAL_ENTRY_IN = 0
        stub.DEAL_ENTRY_OUT = 1
        stub.DEAL_ENTRY_INOUT = 2
        stub.DEAL_ENTRY_OUT_BY = 3
        stub.ACCOUNT_TRADE_MODE_DEMO = 0
        stub.ACCOUNT_TRADE_MODE_CONTEST = 1
        stub.ACCOUNT_TRADE_MODE_REAL = 2
        sys.modules["MetaTrader5"] = stub

    spec = importlib.util.spec_from_file_location("mt5_investor_worker", WORKER_PATH)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_worker_has_zero_trade_execution_calls():
    """Hard security invariant: read-only worker must never call order_send or order_check."""
    src = WORKER_PATH.read_text(encoding="utf-8")
    for forbidden in ("mt5.order_send", "mt5.order_check", "TRADE_ACTION_DEAL", "TRADE_ACTION_PENDING"):
        assert forbidden not in src, f"Forbidden execution symbol found in worker: {forbidden}"


def test_calc_pips_gold_and_fx():
    mod = _load_worker_module()
    assert mod.calc_pips("XAUUSD", "BUY", 3700.00, 3710.50) == 105.0
    assert mod.calc_pips("XAUUSD", "SELL", 3710.50, 3700.00) == 105.0
    assert mod.calc_pips("EURUSD", "BUY", 1.1000, 1.1025) == 25.0
    assert mod.calc_pips("USDJPY", "SELL", 150.50, 150.00) == 50.0


def test_time_weighted_return_ignores_deposits():
    """Myfxbook-grade TWR must not treat a $5,000 deposit as trading profit."""
    mod = _load_worker_module()
    cashflows = [
        {"time": "2026-12-01T00:00:00+00:00", "amount": 10000.0, "comment": "Initial"},
        {"time": "2026-12-03T00:00:00+00:00", "amount": 5000.0, "comment": "Topup"},
    ]
    trades = [
        {"pnl": 1000.0, "closed_at": "2026-12-02T12:00:00+00:00"},  # +10% on 10,000
        {"pnl": -800.0, "closed_at": "2026-12-04T12:00:00+00:00"},  # -5% on 16,000 (11k + 5k)
    ]
    summary, snaps = mod.build_analytics_and_snapshots(
        trades=trades,
        cashflows=cashflows,
        current_balance=15200.0,
        current_equity=15200.0,
    )
    assert summary["total_deposits"] == 15000.0
    assert summary["net_profit"] == 200.0
    # TWR = (1.10 * 0.95 - 1) * 100 = +4.50%
    assert abs(summary["gain_pct"] - 4.5) < 0.05
    assert summary["max_drawdown_pct"] == 5.0
    assert summary["win_rate"] == 50.0
    assert summary["profit_factor"] == 1.25
    assert len(snaps) >= 4
