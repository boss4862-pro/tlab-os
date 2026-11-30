import sqlite3
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from backend.config import DB_PATH


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = get_conn()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS journal_trades (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket TEXT,
            symbol TEXT NOT NULL,
            side TEXT NOT NULL,
            lots REAL NOT NULL,
            entry_price REAL NOT NULL,
            exit_price REAL NOT NULL,
            sl_price REAL DEFAULT 0,
            tp_price REAL DEFAULT 0,
            pnl REAL NOT NULL,
            r_multiple REAL DEFAULT 0,
            risk_usd REAL DEFAULT 100,
            session TEXT DEFAULT 'NY',
            setup_tag TEXT DEFAULT 'Golden Zone',
            followed_plan INTEGER DEFAULT 1,
            notes TEXT DEFAULT '',
            source TEXT DEFAULT 'manual',
            opened_at TEXT NOT NULL,
            closed_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS firewall_config (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            preset TEXT NOT NULL DEFAULT 'ftmo_100k',
            account_balance REAL NOT NULL DEFAULT 100000,
            max_risk_per_trade_pct REAL NOT NULL DEFAULT 1.0,
            daily_dd_limit_pct REAL NOT NULL DEFAULT 5.0,
            max_dd_limit_pct REAL NOT NULL DEFAULT 10.0,
            max_consecutive_losses INTEGER NOT NULL DEFAULT 3,
            news_blackout_minutes INTEGER NOT NULL DEFAULT 5,
            max_gold_spread_points INTEGER NOT NULL DEFAULT 35,
            auto_lockout_minutes INTEGER NOT NULL DEFAULT 30,
            lockout_until TEXT DEFAULT NULL
        );

        CREATE TABLE IF NOT EXISTS mt5_telemetry (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            account_id TEXT DEFAULT 'TLAB-MT5-DEMO',
            broker TEXT DEFAULT 'ICMarkets / Exness Bridge',
            balance REAL DEFAULT 100000,
            equity REAL DEFAULT 101420,
            day_start_equity REAL DEFAULT 100000,
            peak_equity REAL DEFAULT 102100,
            floating_pnl REAL DEFAULT 0,
            open_positions INTEGER DEFAULT 0,
            gold_spread_points REAL DEFAULT 18,
            consecutive_losses INTEGER DEFAULT 0,
            connected INTEGER DEFAULT 0,
            last_heartbeat TEXT DEFAULT NULL
        );

        CREATE TABLE IF NOT EXISTS mt5_pending_plans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            symbol TEXT NOT NULL,
            order_type TEXT NOT NULL,
            entry_price REAL NOT NULL,
            sl_price REAL NOT NULL,
            tp1_price REAL NOT NULL,
            tp2_price REAL DEFAULT 0,
            lots REAL NOT NULL,
            risk_usd REAL NOT NULL,
            confluence_score INTEGER DEFAULT 0,
            firewall_status TEXT NOT NULL,
            firewall_reason TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'QUEUED',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS deployed_agents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            symbol TEXT NOT NULL,
            timeframe TEXT NOT NULL,
            nodes_json TEXT NOT NULL,
            win_rate REAL DEFAULT 0,
            profit_factor REAL DEFAULT 0,
            active INTEGER DEFAULT 1,
            telegram_enabled INTEGER DEFAULT 1,
            last_signal TEXT DEFAULT 'Monitoring live candles...',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS community_posts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            author TEXT NOT NULL,
            role_badge TEXT NOT NULL DEFAULT 'Member',
            symbol TEXT NOT NULL DEFAULT 'XAUUSD',
            style_tag TEXT NOT NULL DEFAULT 'Top-down',
            bias TEXT NOT NULL DEFAULT 'BULLISH',
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            entry_zone TEXT DEFAULT '',
            invalidation TEXT DEFAULT '',
            target_zone TEXT DEFAULT '',
            likes INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS integration_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        """
    )

    # Seed defaults if empty
    cur.execute("SELECT COUNT(*) FROM firewall_config")
    if cur.fetchone()[0] == 0:
        cur.execute(
            """
            INSERT INTO firewall_config (
                id, preset, account_balance, max_risk_per_trade_pct,
                daily_dd_limit_pct, max_dd_limit_pct, max_consecutive_losses,
                news_blackout_minutes, max_gold_spread_points, auto_lockout_minutes
            ) VALUES (1, 'ftmo_100k', 100000, 1.0, 5.0, 10.0, 3, 5, 35, 30)
            """
        )

    cur.execute("SELECT COUNT(*) FROM mt5_telemetry")
    if cur.fetchone()[0] == 0:
        cur.execute("INSERT INTO mt5_telemetry (id) VALUES (1)")

    cur.execute("SELECT COUNT(*) FROM journal_trades")
    if cur.fetchone()[0] == 0:
        now = datetime.now(timezone.utc)
        seed_trades = [
            ("TL-1001", "XAUUSD", "BUY", 0.50, 3542.0, 3566.0, 3530.0, 3566.0, 1200.0, 2.0, 600.0, "London", "Golden Zone FVG", 1, "Sweep SSL + Put Wall overlap", "mt5_sync", -14),
            ("TL-1002", "XAUUSD", "BUY", 0.50, 3558.0, 3546.0, 3546.0, 3582.0, -600.0, -1.0, 600.0, "NY", "MSS Retrace", 1, "Clean SL, respected plan", "mt5_sync", -12),
            ("TL-1003", "XAUUSD", "SELL", 0.45, 3618.0, 3590.0, 3630.0, 3590.0, 1260.0, 2.33, 540.0, "NY", "Call Wall Fade", 1, "Positive GEX pin at 3625 Call Wall", "mt5_sync", -10),
            ("TL-1004", "EURUSD", "SELL", 1.20, 1.0840, 1.0790, 1.0865, 1.0790, 600.0, 2.0, 300.0, "London", "COT Divergence", 1, "Smart money net short", "mt5_sync", -9),
            ("TL-1005", "XAUUSD", "BUY", 0.50, 3585.0, 3615.0, 3573.0, 3615.0, 1500.0, 2.5, 600.0, "NY", "Golden Zone FVG", 1, "Gamma Flip reclaim", "mt5_sync", -7),
            ("TL-1006", "XAUUSD", "SELL", 0.50, 3620.0, 3632.0, 3632.0, 3596.0, -600.0, -1.0, 600.0, "Asia", "Channel Top", 1, "Stopped out on London expansion", "mt5_sync", -6),
            ("TL-1007", "XAUUSD", "SELL", 1.80, 3634.0, 3656.0, 3656.0, 3600.0, -3960.0, -1.0, 3960.0, "NY", "Revenge Over-Lot", 0, "TILT: Over-lot 3.6x after loss, ignored Firewall!", "mt5_sync", -6),
            ("TL-1008", "XAUUSD", "BUY", 0.50, 3605.0, 3638.0, 3593.0, 3638.0, 1650.0, 2.75, 600.0, "London", "4-Step MSS", 1, "Followed plan after Firewall cool-down", "mt5_sync", -4),
            ("TL-1009", "BTCUSD", "BUY", 0.20, 58800.0, 60100.0, 58100.0, 60100.0, 260.0, 1.86, 140.0, "NY", "Negative GEX Break", 1, "Clean breakout momentum", "mt5_sync", -3),
            ("TL-1010", "XAUUSD", "BUY", 0.50, 3612.0, 3644.0, 3600.0, 3644.0, 1600.0, 2.67, 600.0, "NY", "Golden Zone FVG", 1, "Put Wall + Bullish OB confluence", "mt5_sync", -1),
        ]
        for row in seed_trades:
            days_ago = row[-1]
            t_open = (now + timedelta(days=days_ago, hours=-2)).isoformat()
            t_close = (now + timedelta(days=days_ago)).isoformat()
            cur.execute(
                """
                INSERT INTO journal_trades (
                    ticket, symbol, side, lots, entry_price, exit_price, sl_price, tp_price,
                    pnl, r_multiple, risk_usd, session, setup_tag, followed_plan, notes, source,
                    opened_at, closed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (*row[:-1], t_open, t_close),
            )

    cur.execute("SELECT COUNT(*) FROM community_posts")
    if cur.fetchone()[0] == 0:
        now_iso = datetime.now(timezone.utc).isoformat()
        posts = [
            (
                "Boss Desk (TLaB Official)",
                "Boss Official",
                "XAUUSD",
                "OI + SMC Golden Zone",
                "BULLISH",
                "แผนทองคำ NY Session: รอย่อเข้า Golden Zone เหนือ Gamma Flip",
                "CFTC COT เจ้ามือยังถือซื้อสุทธิแข็งแกร่ง ขณะที่ CME Call Wall หนาด้านบน ทำให้การไล่ราคาเสี่ยงโดนย่อ แนะนำรอราคาถอยรับโซน Bullish FVG ซ้อน Put Wall แล้วค่อยหา MSS M5/M15 ยืนยัน",
                "Golden Zone (FVG + Put Wall)",
                "ปิด H1 ใต้ Gamma Flip",
                "CME Call Wall (+2.5R)",
                18,
                now_iso,
            ),
            (
                "Quant Architect",
                "TLaB Quant",
                "XAUUSD",
                "Post-News Playbook",
                "NEUTRAL",
                "สถิติ CPI / NFP 24 ครั้งล่าสุด: 67% กวาด SL สองฝั่งใน 15 นาทีแรก",
                "แนะนำเปิด News Blackout ±5 นาทีบน TLaB MT5 EA ก่อนตัวเลขออก รอให้ตลาดกวาดสภาพคล่องรอบแรกจบก่อนแล้วค่อยเทรดตาม Displacement แท่ง M15",
                "หลังข่าวออก 15 นาที",
                "High/Low แท่งข่าว",
                "±1SD Implied Band",
                14,
                now_iso,
            ),
        ]
        for p in posts:
            cur.execute(
                """
                INSERT INTO community_posts (
                    author, role_badge, symbol, style_tag, bias, title, body,
                    entry_zone, invalidation, target_zone, likes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                p,
            )

    cur.execute("SELECT COUNT(*) FROM deployed_agents")
    if cur.fetchone()[0] == 0:
        now_iso = datetime.now(timezone.utc).isoformat()
        cur.execute(
            """
            INSERT INTO deployed_agents (
                name, symbol, timeframe, nodes_json, win_rate, profit_factor, active, telegram_enabled, last_signal, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
            """,
            (
                "Boss London SSL Sweep + Put Wall",
                "XAUUSD",
                "M15",
                json.dumps(["Session: London/NY", "SSL Liquidity Sweep", "Bullish FVG", "Above Put Wall", "TP 2.2R"]),
                64.2,
                2.48,
                "Scanning live M15 candles · Waiting for Golden Zone touch",
                now_iso,
            ),
        )

    conn.commit()
    conn.close()


def get_setting(key: str, default: str = "") -> str:
    conn = get_conn()
    cur = conn.execute("SELECT value FROM integration_settings WHERE key = ?", (key,))
    row = cur.fetchone()
    conn.close()
    return row["value"] if row else default


def set_setting(key: str, value: str) -> None:
    conn = get_conn()
    conn.execute(
        "INSERT INTO integration_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value),
    )
    conn.commit()
    conn.close()
