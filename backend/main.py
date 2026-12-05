import asyncio
import hmac
import json
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.auth import (
    bootstrap_admin_from_env,
    create_access_token,
    get_current_user_optional,
    get_mt5_bridge_token,
    has_admin_user,
    hash_password,
    require_admin,
    require_auth,
    verify_password,
)
from backend.config import BASE_DIR, settings
from backend.connectors.cme_oi_gex import build_cme_oi_gex
from backend.connectors.fred_macro import fetch_fred_macro
from backend.connectors.liquidity_service import compute_liquidity_payload, fetch_smart_money_cot
from backend.connectors.market_data import (
    compute_cross_market,
    compute_gold_session_intel,
    compute_mtf_votes,
    compute_pivot_levels,
    compute_thai_volatility_clock,
    fetch_candles,
    fetch_cftc_cot,
    fetch_economic_calendar,
    fetch_global_macro_spot,
    fetch_live_gold_news,
    fetch_live_quotes,
    fetch_remote_mirror_json,
)
from backend.connectors.telegram_notifier import get_telegram_credentials, send_telegram_alert
from backend.database import (
    get_admin_snapshot,
    get_conn,
    get_setting,
    init_db,
    set_admin_snapshot,
    set_setting,
)
from backend.engines.backtest_circuit import CIRCUIT_PRESETS, run_circuit_backtest
from backend.engines.bias import normalize_morning_bias
from backend.engines.calc_engine import calculate_kelly_ev, calculate_position_size, run_monte_carlo
from backend.engines.firewall_journal import (
    PROP_PRESETS,
    evaluate_pretrade_firewall,
    get_firewall_state,
    get_journal_analytics,
    import_mt5_report_text,
)
from backend.engines.smc_engine import analyze_smc_and_confluence
from backend.engines.war_room import build_boss_war_room

init_db()
bootstrap_admin_from_env()

app = FastAPI(
    title="Trade Like a Boss (TLaB OS) API",
    version=settings.version,
    description="Member Gold & Macro Terminal + Protected Boss Admin Ops, Live FRED/CME, Deterministic Quant & Trading Bridge v3.08",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-MT5-Token"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), geolocation=()")
    return response


# Sliding-window IP rate limiter (protects auth brute-force, UTM/like spam, and heavy compute)
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def _client_ip(request: Request) -> str:
    xff = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if xff:
        return xff
    return request.client.host if request.client else "unknown"


def _enforce_rate_limit(request: Request, scope: str, limit: int, window_sec: float) -> None:
    now = time.monotonic()
    key = f"{scope}:{_client_ip(request)}"
    dq = _RATE_BUCKETS[key]
    cutoff = now - window_sec
    while dq and dq[0] < cutoff:
        dq.popleft()
    if len(dq) >= limit:
        raise HTTPException(
            status_code=429,
            detail="มีการส่งคำขอถี่เกินกำหนด กรุณารอสักครู่แล้วลองใหม่อีกครั้ง (Rate limit exceeded)",
            headers={"Retry-After": str(int(window_sec))},
        )
    dq.append(now)


# =========================================================
# REQUEST MODELS
# =========================================================
class AuthLoginReq(BaseModel):
    username: str
    password: str


class AuthRegisterReq(BaseModel):
    username: str
    password: str
    display_name: str = ""
    email: str = ""


class AuthSetupAdminReq(BaseModel):
    username: str = "boss"
    password: str
    display_name: str = "Boss Admin"
    setup_token: str | None = None


class ChangePasswordReq(BaseModel):
    current_password: str
    new_password: str


class AdminMemberCreateReq(BaseModel):
    username: str
    password: str
    display_name: str = ""
    email: str = ""
    tier: str = "free"  # free | pro


class AdminMemberUpdateReq(BaseModel):
    display_name: str | None = None
    tier: str | None = None
    is_active: bool | None = None
    new_password: str | None = None


class AdminConfigSaveReq(BaseModel):
    apps_script_v308_url: str | None = None
    apps_script_webhook_secret: str | None = None
    telegram_bot_token: str | None = None
    telegram_chat_id: str | None = None
    fred_api_key: str | None = None
    gemini_api_key: str | None = None
    mt5_bridge_token: str | None = None
    private_links: list[dict[str, str]] | None = None


class AdminSendPlanV308Req(BaseModel):
    pipe_line: str
    playbook: str = ""
    regime: str = ""
    spot_price: float = 0.0
    notify_telegram: bool = True


class CmeStrikeItem(BaseModel):
    futures_strike: float
    call_oi: int
    put_oi: int
    call_delta_oi: int = 0
    put_delta_oi: int = 0
    intraday_volume: int = 0


class CmeSnapshotUploadReq(BaseModel):
    source: str = "CME Daily Bulletin / XAUDaily"
    as_of: str = ""
    strikes: list[CmeStrikeItem]


class AdminOpsSyncReq(BaseModel):
    mt5_readonly: dict[str, Any] | None = None
    content_queue: dict[str, Any] | None = None
    youtube_studio: dict[str, Any] | None = None
    line_oa: dict[str, Any] | None = None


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
    preset: str = "tlab_v308_live"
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
    account_id: str = "TLAB-MT5-READONLY"
    broker: str = "MT5 Bridge"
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
    author: str = "Member"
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
    message: str = "Trade Like a Boss (TLaB OS) เชื่อมต่อ Telegram สำเร็จแล้ว"


# =========================================================
# AUTHENTICATION (BOSS ADMIN + MEMBER ROLES)
# =========================================================
@app.get("/api/auth/status")
async def api_auth_status(user: dict[str, Any] | None = Depends(get_current_user_optional)) -> dict[str, Any]:
    return {
        "backend_online": True,
        "needs_admin_setup": not has_admin_user(),
        "authenticated": user is not None,
        "user": user,
    }


@app.post("/api/auth/setup-admin")
async def api_setup_admin(req: AuthSetupAdminReq, request: Request) -> dict[str, Any]:
    _enforce_rate_limit(request, "auth_setup", 8, 300.0)
    if has_admin_user():
        raise HTTPException(status_code=409, detail="มีบัญชี Boss Admin อยู่แล้ว ไม่สามารถตั้งค่าซ้ำได้")
    # Without this, anyone could claim admin whenever the (ephemeral) DB is fresh.
    if not settings.setup_token or not hmac.compare_digest(req.setup_token or "", settings.setup_token):
        raise HTTPException(status_code=403, detail="ปิดการตั้ง Admin ผ่านเว็บ: ตั้ง TLAB_ADMIN_PASSWORD บนเซิร์ฟเวอร์แทน")
    uname = req.username.strip().lower()
    if len(uname) < 3 or len(req.password) < 8:
        raise HTTPException(status_code=400, detail="ชื่อผู้ใช้ต้องอย่างน้อย 3 ตัวอักษร และรหัสผ่านต้องอย่างน้อย 8 ตัวอักษร")
    now_iso = datetime.now(timezone.utc).isoformat()
    pw_hash = hash_password(req.password)
    conn = get_conn()
    cur = conn.execute(
        """
        INSERT INTO users (username, display_name, email, role, tier, password_hash, is_active, created_at, last_login_at)
        VALUES (?, ?, '', 'admin', 'boss', ?, 1, ?, ?)
        """,
        (uname, req.display_name.strip() or "Boss Admin", pw_hash, now_iso, now_iso),
    )
    uid = cur.lastrowid
    conn.commit()
    conn.close()
    user = {"id": uid, "username": uname, "display_name": req.display_name.strip() or "Boss Admin", "role": "admin", "tier": "boss"}
    return {"ok": True, "access_token": create_access_token(user), "token_type": "bearer", "user": user}


@app.post("/api/auth/register")
async def api_register_member(req: AuthRegisterReq, request: Request) -> dict[str, Any]:
    _enforce_rate_limit(request, "auth_register", 10, 300.0)
    uname = req.username.strip().lower()
    if len(uname) < 3 or len(req.password) < 6:
        raise HTTPException(status_code=400, detail="ชื่อผู้ใช้ต้องอย่างน้อย 3 ตัวอักษร และรหัสผ่านอย่างน้อย 6 ตัวอักษร")
    now_iso = datetime.now(timezone.utc).isoformat()
    pw_hash = hash_password(req.password)
    conn = get_conn()
    exists = conn.execute("SELECT id FROM users WHERE username = ?", (uname,)).fetchone()
    if exists:
        conn.close()
        raise HTTPException(status_code=409, detail="ชื่อผู้ใช้นี้มีในระบบแล้ว")
    # Self-registration ALWAYS creates role='member', tier='free'
    cur = conn.execute(
        """
        INSERT INTO users (username, display_name, email, role, tier, password_hash, is_active, created_at, last_login_at)
        VALUES (?, ?, ?, 'member', 'free', ?, 1, ?, ?)
        """,
        (uname, req.display_name.strip() or uname, req.email.strip(), pw_hash, now_iso, now_iso),
    )
    uid = cur.lastrowid
    conn.commit()
    conn.close()
    user = {"id": uid, "username": uname, "display_name": req.display_name.strip() or uname, "role": "member", "tier": "free"}
    return {"ok": True, "access_token": create_access_token(user), "token_type": "bearer", "user": user}


@app.post("/api/auth/login")
async def api_login(req: AuthLoginReq, request: Request) -> dict[str, Any]:
    _enforce_rate_limit(request, "auth_login", 12, 300.0)
    uname = req.username.strip().lower()
    conn = get_conn()
    row = conn.execute("SELECT * FROM users WHERE username = ?", (uname,)).fetchone()
    if not row or not verify_password(req.password, row["password_hash"]):
        conn.close()
        raise HTTPException(status_code=401, detail="ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง")
    if not row["is_active"]:
        conn.close()
        raise HTTPException(status_code=403, detail="บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อแอดมิน")
    now_iso = datetime.now(timezone.utc).isoformat()
    conn.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (now_iso, row["id"]))
    conn.commit()
    conn.close()
    user = {
        "id": row["id"],
        "username": row["username"],
        "display_name": row["display_name"],
        "email": row["email"],
        "role": row["role"],
        "tier": row["tier"],
    }
    return {"ok": True, "access_token": create_access_token(user), "token_type": "bearer", "user": user}


@app.get("/api/auth/me")
async def api_auth_me(user: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    return {"user": user}


@app.post("/api/auth/change-password")
async def api_change_password(req: ChangePasswordReq, user: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    if len(req.new_password) < 8:
        raise HTTPException(status_code=400, detail="รหัสผ่านใหม่ต้องอย่างน้อย 8 ตัวอักษร")
    conn = get_conn()
    row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
    if not row or not verify_password(req.current_password, row["password_hash"]):
        conn.close()
        raise HTTPException(status_code=401, detail="รหัสผ่านเดิมไม่ถูกต้อง")
    conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(req.new_password), user["id"]))
    conn.commit()
    conn.close()
    return {"ok": True, "message": "เปลี่ยนรหัสผ่านเรียบร้อยแล้ว"}


# =========================================================
# BOSS-ONLY ADMIN BACK-OFFICE (/api/admin/*)
# =========================================================
@app.get("/api/admin/workspace")
async def api_admin_workspace(admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    tg_token, tg_chat = get_telegram_credentials()
    apps_url = get_setting("apps_script_v308_url", "") or settings.apps_script_v308_url
    apps_secret = get_setting("apps_script_webhook_secret", "") or settings.apps_script_webhook_secret
    fred_key = get_setting("fred_api_key", "") or settings.fred_api_key
    gemini_key = get_setting("gemini_api_key", "") or settings.gemini_api_key
    mt5_token = get_mt5_bridge_token()

    raw_links = get_setting("admin_private_links", "[]")
    try:
        private_links = json.loads(raw_links)
    except Exception:
        private_links = []

    conn = get_conn()
    member_counts = {
        "total": conn.execute("SELECT COUNT(*) FROM users WHERE role = 'member'").fetchone()[0],
        "pro": conn.execute("SELECT COUNT(*) FROM users WHERE role = 'member' AND tier = 'pro' AND is_active = 1").fetchone()[0],
        "active": conn.execute("SELECT COUNT(*) FROM users WHERE role = 'member' AND is_active = 1").fetchone()[0],
    }
    conn.close()

    return {
        "admin": admin["username"],
        "integrations": {
            "apps_script_v308_configured": bool(apps_url),
            "apps_script_v308_masked": (apps_url[:36] + "..." + apps_url[-8:]) if len(apps_url) > 48 else apps_url,
            "apps_script_secret_configured": bool(apps_secret),
            "telegram_configured": bool(tg_token and tg_chat),
            "telegram_chat_id": tg_chat,
            "fred_configured": bool(fred_key),
            "gemini_configured": bool(gemini_key),
            "mt5_bridge_token_masked": (mt5_token[:10] + "..." + mt5_token[-4:]) if len(mt5_token) > 16 else "***",
        },
        "private_links": private_links,
        "member_counts": member_counts,
        "snapshots": {
            "cme_oi": get_admin_snapshot("cme_oi_snapshot"),
            "mt5_readonly": get_admin_snapshot("ops_mt5_readonly"),
            "content_queue": get_admin_snapshot("ops_content_queue"),
            "youtube_studio": get_admin_snapshot("ops_youtube_studio"),
            "line_oa": get_admin_snapshot("ops_line_oa"),
        },
    }


@app.post("/api/admin/config")
async def api_admin_save_config(req: AdminConfigSaveReq, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    if req.apps_script_v308_url is not None:
        set_setting("apps_script_v308_url", req.apps_script_v308_url.strip())
    if req.apps_script_webhook_secret is not None:
        set_setting("apps_script_webhook_secret", req.apps_script_webhook_secret.strip())
    if req.telegram_bot_token is not None and req.telegram_bot_token.strip():
        set_setting("telegram_bot_token", req.telegram_bot_token.strip())
    if req.telegram_chat_id is not None:
        set_setting("telegram_chat_id", req.telegram_chat_id.strip())
    if req.fred_api_key is not None and req.fred_api_key.strip():
        set_setting("fred_api_key", req.fred_api_key.strip())
    if req.gemini_api_key is not None and req.gemini_api_key.strip():
        set_setting("gemini_api_key", req.gemini_api_key.strip())
    if req.mt5_bridge_token is not None and req.mt5_bridge_token.strip():
        set_setting("mt5_bridge_token", req.mt5_bridge_token.strip())
    if req.private_links is not None:
        clean_links = [
            {"label": str(item.get("label", "")).strip(), "url": str(item.get("url", "")).strip()}
            for item in req.private_links
            if item.get("label") and item.get("url")
        ]
        set_setting("admin_private_links", json.dumps(clean_links, ensure_ascii=False))
    return {"ok": True, "message": "บันทึกการตั้งค่าหลังบ้านลงฐานข้อมูลเซิร์ฟเวอร์เรียบร้อยแล้ว"}


@app.post("/api/admin/send-plan-v308")
async def api_admin_send_plan_v308(req: AdminSendPlanV308Req, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    apps_url = get_setting("apps_script_v308_url", "") or settings.apps_script_v308_url
    apps_secret = get_setting("apps_script_webhook_secret", "") or settings.apps_script_webhook_secret
    if not apps_url:
        raise HTTPException(status_code=400, detail="ยังไม่ได้ตั้งค่า Apps Script URL ของ Trading Bridge v3.08 ในหลังบ้าน")
    payload = {
        "secret": apps_secret,
        "source": "TLaB_OS_Admin",
        "status": "Pending",
        "pipe_line": req.pipe_line,
        "playbook": req.playbook,
        "regime": req.regime,
        "spot_price": req.spot_price,
    }
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            r = await client.post(apps_url, json=payload)
            ok = 200 <= r.status_code < 300
            body_preview = r.text[:160]
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"เชื่อมต่อ Apps Script v3.08 ไม่สำเร็จ: {exc}")

    if ok and req.notify_telegram:
        await send_telegram_alert(
            f"<b>TLaB OS Admin → Trading Bridge v3.08</b>\n"
            f"Playbook: {req.playbook or 'Manual'} | Spot: {req.spot_price}\n"
            f"<code>{req.pipe_line[:140]}</code>"
        )
    return {"ok": ok, "status_code": r.status_code, "message": f"ส่งเข้า Trading Bridge v3.08 แล้ว ({r.status_code}): {body_preview}"}


@app.post("/api/admin/cme-snapshot")
async def api_admin_cme_snapshot(req: CmeSnapshotUploadReq, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    if len(req.strikes) < 3:
        raise HTTPException(status_code=400, detail="ต้องมีข้อมูลอย่างน้อย 3 Strike เพื่อคำนวณกำแพง OI/GEX")
    payload = {
        "source": req.source,
        "as_of": req.as_of or datetime.now(timezone.utc).isoformat(),
        "strikes": [s.model_dump() for s in req.strikes],
    }
    ts = set_admin_snapshot("cme_oi_snapshot", payload)
    return {"ok": True, "strikes_count": len(req.strikes), "updated_at": ts}


@app.post("/api/admin/ops-sync")
async def api_admin_ops_sync(req: AdminOpsSyncReq, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    updated = []
    if req.mt5_readonly is not None:
        # Strip any accidental sensitive keys like login/password
        safe_mt5 = {k: v for k, v in req.mt5_readonly.items() if k.lower() not in ("login", "password", "account_login", "investor_password")}
        set_admin_snapshot("ops_mt5_readonly", safe_mt5)
        updated.append("mt5_readonly")
    if req.content_queue is not None:
        set_admin_snapshot("ops_content_queue", req.content_queue)
        updated.append("content_queue")
    if req.youtube_studio is not None:
        set_admin_snapshot("ops_youtube_studio", req.youtube_studio)
        updated.append("youtube_studio")
    if req.line_oa is not None:
        set_admin_snapshot("ops_line_oa", req.line_oa)
        updated.append("line_oa")
    return {"ok": True, "updated": updated}


@app.get("/api/admin/members")
async def api_admin_list_members(admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    conn = get_conn()
    rows = [
        dict(r)
        for r in conn.execute(
            "SELECT id, username, display_name, email, role, tier, is_active, created_at, last_login_at FROM users ORDER BY id DESC"
        ).fetchall()
    ]
    conn.close()
    return {"members": rows}


@app.post("/api/admin/members")
async def api_admin_create_member(req: AdminMemberCreateReq, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    uname = req.username.strip().lower()
    if len(uname) < 3 or len(req.password) < 6:
        raise HTTPException(status_code=400, detail="ชื่อผู้ใช้ต้องอย่างน้อย 3 ตัวอักษร และรหัสผ่านอย่างน้อย 6 ตัวอักษร")
    tier = req.tier if req.tier in ("free", "pro") else "free"
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_conn()
    if conn.execute("SELECT id FROM users WHERE username = ?", (uname,)).fetchone():
        conn.close()
        raise HTTPException(status_code=409, detail="ชื่อผู้ใช้นี้มีอยู่แล้ว")
    cur = conn.execute(
        """
        INSERT INTO users (username, display_name, email, role, tier, password_hash, is_active, created_at)
        VALUES (?, ?, ?, 'member', ?, ?, 1, ?)
        """,
        (uname, req.display_name.strip() or uname, req.email.strip(), tier, hash_password(req.password), now_iso),
    )
    uid = cur.lastrowid
    conn.commit()
    conn.close()
    return {"ok": True, "id": uid, "username": uname, "tier": tier}


@app.patch("/api/admin/members/{user_id}")
async def api_admin_update_member(user_id: int, req: AdminMemberUpdateReq, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT id, role FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="ไม่พบสมาชิกนี้")
    if req.display_name is not None:
        conn.execute("UPDATE users SET display_name = ? WHERE id = ?", (req.display_name.strip(), user_id))
    if req.tier is not None and req.tier in ("free", "pro", "boss"):
        conn.execute("UPDATE users SET tier = ? WHERE id = ?", (req.tier, user_id))
    if req.is_active is not None and row["role"] != "admin":
        conn.execute("UPDATE users SET is_active = ? WHERE id = ?", (1 if req.is_active else 0, user_id))
    if req.new_password is not None and len(req.new_password) >= 6:
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(req.new_password), user_id))
    conn.commit()
    conn.close()
    return {"ok": True, "updated_id": user_id}


@app.delete("/api/admin/members/{user_id}")
async def api_admin_delete_member(user_id: int, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT role FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="ไม่พบสมาชิกนี้")
    if row["role"] == "admin":
        conn.close()
        raise HTTPException(status_code=400, detail="ไม่สามารถลบบัญชี Boss Admin ได้")
    conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
    conn.commit()
    conn.close()
    return {"ok": True, "deleted_id": user_id}


# =========================================================
# HEALTH & LIVE TELEMETRY (PUBLIC SAFE — ZERO SECRETS)
# =========================================================
@app.get("/api/health")
async def health() -> dict[str, Any]:
    quotes = await fetch_live_quotes()
    fred = await fetch_fred_macro()
    cme_snap = get_admin_snapshot("cme_oi_snapshot")
    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.version,
        "auth_enabled": True,
        "connectors": {
            "spot_feed": quotes["XAUUSD"]["source"],
            "cftc_cot": "Official Socrata API (Live)",
            "forexfactory_calendar": "Official JSON Feed (Live)",
            "fred_macro": fred["source"],
            "liquidity_model": "Snapshot" if cme_snap else "Spot-Anchored Estimated Model",
            "mcp_server": "Active (4 Tool Domains: intel, calc, backtest, guard)",
        },
        "quotes": quotes,
    }


@app.get("/api/quotes")
async def api_quotes() -> dict[str, Any]:
    return await fetch_live_quotes()


@app.get("/api/macro/fred")
async def api_macro_fred() -> dict[str, Any]:
    return await fetch_fred_macro()


def _load_public_json(rel_path: str) -> dict[str, Any] | None:
    path = BASE_DIR / "frontend" / "public" / rel_path
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            pass
    dist_path = BASE_DIR / "frontend" / "dist" / rel_path
    if dist_path.exists():
        try:
            return json.loads(dist_path.read_text(encoding="utf-8"))
        except Exception:
            pass
    return None


def _pick_fresher_json(local_data: dict[str, Any] | None, remote_data: dict[str, Any] | None) -> dict[str, Any] | None:
    if not remote_data:
        return local_data
    if not local_data:
        return remote_data
    def _stamp(d: dict[str, Any]) -> str:
        return str(d.get("updated_at_ict") or d.get("generated_at_ict") or d.get("updated_at") or d.get("date_ict") or "")
    return remote_data if _stamp(remote_data) >= _stamp(local_data) else local_data


async def _load_fresh_public_json(rel_path: str) -> dict[str, Any] | None:
    local_data = _load_public_json(rel_path)
    remote_data = await fetch_remote_mirror_json(rel_path, ttl=300.0)
    return _pick_fresher_json(local_data, remote_data)


async def _load_morning_intel_fresh() -> dict[str, Any] | None:
    snap = get_admin_snapshot("morning_intel")
    file_or_remote = await _load_fresh_public_json("morning_intel.json")
    # One shared parser keeps the Up/Down bias identical on every card.
    return normalize_morning_bias(_pick_fresher_json(file_or_remote, snap))


@app.get("/api/morning-intel")
async def api_morning_intel() -> dict[str, Any]:
    return (await _load_morning_intel_fresh()) or {"has_morning_brief": False}


@app.get("/api/market-state")
async def api_market_state() -> dict[str, Any]:
    return (await _load_fresh_public_json("market_state.json")) or {"schema": "tlab-market-state-v1", "member_safe": True}


@app.get("/api/history")
async def api_history() -> dict[str, Any]:
    return (await _load_fresh_public_json("history/daily_history.json")) or {"schema": "tlab-daily-history-v1", "days": []}


@app.get("/api/news")
async def api_live_news(limit: int = Query(18, ge=1, le=40)) -> dict[str, Any]:
    return await fetch_live_gold_news(limit=limit)


class UtmEventReq(BaseModel):
    event_type: str = "page_view"  # page_view | line_oa_click | share_copy
    page: str = "today"
    utm_source: str = "direct"
    utm_medium: str = ""
    utm_campaign: str = ""
    utm_content: str = ""


@app.post("/api/utm/track")
async def api_utm_track(req: UtmEventReq, request: Request) -> dict[str, Any]:
    _enforce_rate_limit(request, "utm_track", 30, 60.0)
    evt = req.event_type.strip().lower()[:32]
    if evt not in ("page_view", "line_oa_click", "share_copy"):
        evt = "page_view"
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_conn()
    try:
        conn.execute(
            "INSERT INTO utm_events (event_type, page, utm_source, utm_medium, utm_campaign, utm_content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                evt,
                (req.page or "today")[:32],
                (req.utm_source or "direct")[:64],
                (req.utm_medium or "")[:64],
                (req.utm_campaign or "")[:64],
                (req.utm_content or "")[:64],
                now_iso,
            ),
        )
        conn.commit()
    finally:
        conn.close()
    return {"ok": True}


@app.get("/api/admin/utm-summary")
async def api_admin_utm_summary(_admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    conn = get_conn()
    try:
        rows = conn.execute(
            """
            SELECT utm_source,
                   SUM(CASE WHEN event_type='page_view' THEN 1 ELSE 0 END) AS views,
                   SUM(CASE WHEN event_type='line_oa_click' THEN 1 ELSE 0 END) AS line_clicks,
                   SUM(CASE WHEN event_type='share_copy' THEN 1 ELSE 0 END) AS shares
            FROM utm_events
            GROUP BY utm_source
            ORDER BY line_clicks DESC, views DESC
            LIMIT 30
            """
        ).fetchall()
        total = conn.execute("SELECT COUNT(*) AS c FROM utm_events").fetchone()["c"]
        return {
            "total_events": total,
            "by_source": [dict(r) for r in rows],
        }
    finally:
        conn.close()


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
    user: dict[str, Any] | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    sym = symbol.upper().replace("/", "")
    tf = timeframe.upper()
    is_admin = bool(user and user.get("role") == "admin")

    market, cot, calendar, vol_clock, global_macro, fred, mtf_votes, morning_intel, market_state = await asyncio.gather(
        fetch_candles(sym, tf, limit=160),
        fetch_cftc_cot(),
        fetch_economic_calendar(),
        compute_thai_volatility_clock(sym),
        fetch_global_macro_spot(),
        fetch_fred_macro(),
        compute_mtf_votes(sym),
        _load_morning_intel_fresh(),
        _load_fresh_public_json("market_state.json"),
    )

    if not market["candles"]:
        raise HTTPException(status_code=503, detail="ไม่มีข้อมูลแท่งเทียนล่าสุด")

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

    futures_gc = global_macro.get("futures_gc")
    real_basis = round(futures_gc - spot_adjusted, 2) if (sym == "XAUUSD" and futures_gc) else global_macro.get("real_basis")
    gm_payload = {**global_macro}
    if real_basis is not None:
        gm_payload["real_basis"] = real_basis

    # Overlay genuine FRED Real Yield (DFII10) & Fed Rate when live/snapshot exists
    fred_series = fred.get("series", {})
    if fred_series.get("real_yield_10y", {}).get("value") is not None:
        gm_payload["real_yield_10y"] = fred_series["real_yield_10y"]["value"]
        gm_payload["real_yield_source"] = f"FRED DFII10 ({fred_series['real_yield_10y']['date']})"
        gm_payload["real_yield_is_live"] = True
    else:
        gm_payload["real_yield_source"] = "Estimated (US10Y - 2.3%)"
        gm_payload["real_yield_is_live"] = False

    oi_gex = build_cme_oi_gex(spot_adjusted, atr_est, expiry_mode=expiry_mode, real_basis_override=real_basis) if (sym == "XAUUSD" and is_admin) else None
    session_intel = compute_gold_session_intel(candles)
    pivots = compute_pivot_levels(candles)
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
        "fred_macro": fred,
        "morning_intel": morning_intel,
        "market_state": market_state,
        "killzone": session_intel["killzone"],
        "adr": session_intel["adr"],
        "asia_range": session_intel["asia_range"],
        "pivots": pivots,
        "mtf_votes": mtf_votes,
        "smc": smc,
        "vol_clock": vol_clock,
        "next_high_impact": calendar.get("next_high_impact"),
        "in_news_blackout": calendar.get("in_news_blackout", False),
        "war_room": war_room,
    }


_MACRO_TTL = 30.0          # fresh window: serve straight from memory
_MACRO_STALE_MAX = 900.0   # serve stale instantly (and refresh in background) up to 15 min
_MACRO_PART_TIMEOUT = 4.5  # one slow upstream never blocks the whole response
_MACRO_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_MACRO_PARTS: dict[str, Any] = {}
_MACRO_REFRESHING: set[str] = set()


async def _macro_part(name: str, coro: Any) -> Any:
    """Run one upstream with a timeout; fall back to its last good value."""
    try:
        value = await asyncio.wait_for(coro, timeout=_MACRO_PART_TIMEOUT)
        _MACRO_PARTS[name] = value
        return value
    except Exception:
        return _MACRO_PARTS.get(name)


async def _build_macro(sym: str) -> dict[str, Any]:
    cross, cot, calendar, vol_clock, global_macro, fred, live_news, morning_intel, market_state = await asyncio.gather(
        _macro_part("cross", compute_cross_market()),
        _macro_part("cot", fetch_cftc_cot()),
        _macro_part("calendar", fetch_economic_calendar()),
        _macro_part(f"vol:{sym}", compute_thai_volatility_clock(sym)),
        _macro_part("global_macro", fetch_global_macro_spot()),
        _macro_part("fred", fetch_fred_macro()),
        _macro_part("news", fetch_live_gold_news()),
        _macro_part("morning", _load_morning_intel_fresh()),
        _macro_part("market_state", _load_fresh_public_json("market_state.json")),
    )
    return {
        "cross_market": cross,
        "global_macro": global_macro,
        "fred_macro": fred,
        "morning_intel": morning_intel,
        "market_state": market_state,
        "cot": cot,
        "calendar": calendar,
        "vol_clock": vol_clock,
        "live_news": live_news,
        "generated_at": time.time(),
    }


async def _refresh_macro(sym: str) -> None:
    try:
        _MACRO_CACHE[sym] = (time.time(), await _build_macro(sym))
    finally:
        _MACRO_REFRESHING.discard(sym)


@app.get("/api/macro")
async def api_macro(symbol: str = Query("XAUUSD")) -> dict[str, Any]:
    """Parallel upstream fetch + TTL cache + stale-while-revalidate (was ~5.4 s cold on every call)."""
    sym = symbol.upper()
    hit = _MACRO_CACHE.get(sym)
    if hit:
        age = time.time() - hit[0]
        if age < _MACRO_TTL:
            return hit[1]
        if age < _MACRO_STALE_MAX:
            if sym not in _MACRO_REFRESHING:
                _MACRO_REFRESHING.add(sym)
                asyncio.create_task(_refresh_macro(sym))
            return hit[1]
    data = await _build_macro(sym)
    _MACRO_CACHE[sym] = (time.time(), data)
    return data


@app.get("/api/liquidity-map")
async def api_liquidity_map(expiry_mode: str = Query("all")) -> dict[str, Any]:
    """Member-safe liquidity zones (no source names, no raw contract tables)."""
    return await compute_liquidity_payload(expiry_mode if expiry_mode in ("all", "weekly", "0dte") else "all")


@app.get("/api/smart-money")
async def api_smart_money() -> dict[str, Any]:
    """Weekly Managed Money vs Commercials positioning for gold (CFTC public data)."""
    return await fetch_smart_money_cot()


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
async def api_calc_mc(req: MonteCarloReq, request: Request) -> dict[str, Any]:
    _enforce_rate_limit(request, "calc_mc", 25, 60.0)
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
# VISUAL STRATEGY CIRCUIT BACKTESTER & AGENTS
# =========================================================
@app.get("/api/backtest/presets")
async def api_bt_presets() -> dict[str, Any]:
    return {"presets": list(CIRCUIT_PRESETS.values())}


@app.post("/api/backtest/run")
async def api_bt_run(req: BacktestReq, request: Request) -> dict[str, Any]:
    _enforce_rate_limit(request, "backtest", 20, 60.0)
    data = await fetch_candles(req.symbol.upper(), req.timeframe.upper(), limit=200)
    if not data["candles"]:
        raise HTTPException(status_code=503, detail="ไม่มีข้อมูลแท่งเทียนสำหรับทดสอบ")
    return run_circuit_backtest(
        candles=data["candles"],
        preset_id=req.preset_id,
        custom_prompt=req.custom_prompt,
        initial_capital=req.initial_capital,
        risk_pct=req.risk_pct,
        tp_rr_override=req.tp_rr_override,
    )


@app.get("/api/agents")
async def api_list_agents(admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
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
async def api_deploy_agent(req: DeployAgentReq, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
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
            f"<b>TLaB 24/7 Agent Deployed</b>\n"
            f"ชื่อ: {req.name}\nสินทรัพย์: {req.symbol} ({req.timeframe})\n"
            f"WR: {req.win_rate}% · PF: {req.profit_factor}"
        )
    return {"ok": True, "id": agent_id, "telegram": tg_res}


@app.delete("/api/agents/{agent_id}")
async def api_delete_agent(agent_id: int, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    conn = get_conn()
    conn.execute("DELETE FROM deployed_agents WHERE id = ?", (agent_id,))
    conn.commit()
    conn.close()
    return {"ok": True, "deleted_id": agent_id}


# =========================================================
# MT5 RISK FIREWALL, PROP-FIRM GUARDIAN & JOURNAL FORENSICS
# =========================================================
@app.get("/api/firewall")
async def api_get_firewall(user: dict[str, Any] | None = Depends(get_current_user_optional)) -> dict[str, Any]:
    return get_firewall_state(include_private_telemetry=bool(user and user.get("role") == "admin"))


@app.post("/api/firewall/config")
async def api_update_firewall(req: FirewallConfigReq, user: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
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
async def api_queue_mt5_plan(req: QueueMt5PlanReq, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    cal = await fetch_economic_calendar()
    quotes = await fetch_live_quotes()
    spread = quotes.get(req.symbol.upper(), {}).get("spread_points")
    if spread is None:
        raise HTTPException(status_code=503, detail="ไม่มีข้อมูลสเปรดล่าสุด")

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
        tg_res = await send_telegram_alert(
            f"<b>TLaB MT5 Plan #{plan_id} ({status})</b>\n"
            f"{req.order_type} <b>{req.symbol}</b> · {req.lots} Lots\n"
            f"Entry: {req.entry_price} | SL: {req.sl_price} | TP1: {req.tp1_price}\n"
            f"Firewall: {fw['reason']}"
        )

    return {"id": plan_id, "status": status, "firewall": fw, "telegram": tg_res}


@app.post("/api/mt5/heartbeat")
async def api_mt5_heartbeat(req: Mt5HeartbeatReq) -> dict[str, Any]:
    expected = get_mt5_bridge_token()
    if not hmac.compare_digest(req.token or "", expected):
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
async def api_mt5_ack_plan(
    plan_id: int,
    token: str | None = Query(default=None),
    x_mt5_token: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
    status: str = Query("EXECUTED"),
) -> dict[str, Any]:
    expected = get_mt5_bridge_token()
    bearer = authorization[7:].strip() if (authorization and authorization.lower().startswith("bearer ")) else ""
    supplied = (x_mt5_token or bearer or token or "").strip()
    if not supplied or not hmac.compare_digest(supplied, expected):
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
async def api_journal(
    symbol: str = Query("ALL"),
    days: int = Query(90),
    user: dict[str, Any] | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    return get_journal_analytics(
        symbol_filter=symbol,
        days=days,
        user_id=user["id"] if user else None,
        is_admin=bool(user and user.get("role") == "admin"),
    )


@app.post("/api/journal/trade")
async def api_add_trade(req: NewTradeReq, user: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    r_mult = round(req.pnl / max(1.0, req.risk_usd), 2)
    conn = get_conn()
    cur = conn.execute(
        """
        INSERT INTO journal_trades (
            user_id, ticket, symbol, side, lots, entry_price, exit_price, sl_price, tp_price,
            pnl, r_multiple, risk_usd, session, setup_tag, followed_plan, notes, source, opened_at, closed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)
        """,
        (
            user["id"],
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
async def api_import_mt5(file: UploadFile = File(...), user: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    raw = await file.read(5 * 1024 * 1024 + 1)
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="ไฟล์ใหญ่เกิน 5 MB กรุณาแยกช่วงวันที่แล้วนำเข้าใหม่")
    text = raw.decode("utf-8", errors="ignore")
    return import_mt5_report_text(text, user_id=int(user["id"]))


@app.delete("/api/journal/trade/{trade_id}")
async def api_delete_trade(trade_id: int, user: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    conn = get_conn()
    if user["role"] == "admin":
        cur = conn.execute("DELETE FROM journal_trades WHERE id = ?", (trade_id,))
    else:
        cur = conn.execute("DELETE FROM journal_trades WHERE id = ? AND user_id = ?", (trade_id, user["id"]))
    deleted = cur.rowcount
    conn.commit()
    conn.close()
    if deleted == 0:
        raise HTTPException(status_code=404, detail="ไม่พบรายการเทรดนี้หรือคุณไม่มีสิทธิ์ลบ")
    return {"ok": True, "deleted_id": trade_id}


@app.post("/api/journal/reset")
async def api_reset_journal(user: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    conn = get_conn()
    if user["role"] == "admin":
        conn.execute("DELETE FROM journal_trades WHERE user_id = ? OR user_id = 0", (user["id"],))
    else:
        conn.execute("DELETE FROM journal_trades WHERE user_id = ?", (user["id"],))
    conn.commit()
    conn.close()
    return {"ok": True, "message": "ล้างประวัติการเทรดส่วนตัวเรียบร้อย พร้อมบันทึกพอร์ตจริงแล้ว"}


# =========================================================
# COMMUNITY STRATEGY BOARD (MEMBER AUTH FOR POSTING)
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
async def api_create_post(req: CommunityPostReq, user: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    if len(req.title.strip()) < 4 or len(req.body.strip()) < 8:
        raise HTTPException(status_code=400, detail="หัวข้อและเนื้อหาต้องชัดเจน")
    now_iso = datetime.now(timezone.utc).isoformat()
    badge = "Boss Official" if user["role"] == "admin" else ("Pro Member" if user["tier"] == "pro" else "Member")
    conn = get_conn()
    cur = conn.execute(
        """
        INSERT INTO community_posts (
            author, role_badge, symbol, style_tag, bias, title, body,
            entry_zone, invalidation, target_zone, likes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (
            user["display_name"] or req.author.strip() or "Member",
            badge,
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
async def api_like_post(post_id: int, request: Request, user: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    _enforce_rate_limit(request, "community_like", 30, 60.0)
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_conn()
    cur = conn.execute(
        "INSERT OR IGNORE INTO community_post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)",
        (post_id, user["id"], now_iso),
    )
    if cur.rowcount > 0:
        conn.execute("UPDATE community_posts SET likes = likes + 1 WHERE id = ?", (post_id,))
    row = conn.execute("SELECT likes FROM community_posts WHERE id = ?", (post_id,)).fetchone()
    conn.commit()
    conn.close()
    return {"ok": True, "likes": row["likes"] if row else 0, "already_liked": cur.rowcount == 0}


# =========================================================
# LEGACY INTEGRATIONS ENDPOINTS (ADMIN ONLY)
# =========================================================
@app.get("/api/integrations")
async def api_get_integrations(admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    tg_token, tg_chat = get_telegram_credentials()
    mt5_token = get_mt5_bridge_token()
    mcp_path = str(BASE_DIR / "mcp_server" / "tlab_mcp_server.py")
    venv_py = str(BASE_DIR / ".venv" / "bin" / "python")
    return {
        "telegram": {
            "configured": bool(tg_token and tg_chat),
            "chat_id": tg_chat,
            "bot_token_masked": (tg_token[:8] + "..." + tg_token[-4:]) if len(tg_token) > 12 else "",
        },
        "mt5_bridge": {
            "endpoint_heartbeat": "/api/mt5/heartbeat",
            "token": mt5_token,
            "production_pipe": "Trading Bridge v3.08 (Apps Script + VPS EA v3.08)",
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
        },
    }


@app.post("/api/integrations/save")
async def api_save_integrations(req: IntegrationSaveReq, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    if req.telegram_bot_token is not None and req.telegram_bot_token.strip():
        set_setting("telegram_bot_token", req.telegram_bot_token.strip())
    if req.telegram_chat_id is not None:
        set_setting("telegram_chat_id", req.telegram_chat_id.strip())
    if req.mt5_bridge_token is not None and req.mt5_bridge_token.strip():
        set_setting("mt5_bridge_token", req.mt5_bridge_token.strip())
    return {"ok": True, "message": "บันทึกการตั้งค่าตัวเชื่อมเรียบร้อยแล้ว"}


@app.post("/api/integrations/telegram-test")
async def api_telegram_test(req: TelegramTestReq, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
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
        candidate = (DIST_DIR / full_path).resolve()
        if full_path and candidate.is_relative_to(DIST_DIR.resolve()) and candidate.is_file():
            return FileResponse(str(candidate))
        index = DIST_DIR / "index.html"
        if index.exists():
            return FileResponse(str(index))
        return JSONResponse({"status": "TLaB OS API running (frontend dist not built yet)"})
