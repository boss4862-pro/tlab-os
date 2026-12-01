import base64
import hashlib
import hmac
import json
import secrets
import time
from datetime import datetime, timezone
from typing import Any

from fastapi import Header, HTTPException

from backend.config import settings
from backend.database import get_conn, get_setting, set_setting

PBKDF2_ITERATIONS = 200_000


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    pad = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + pad)


def get_jwt_secret() -> str:
    if settings.api_secret:
        return settings.api_secret
    stored = get_setting("runtime_jwt_secret", "")
    if not stored:
        stored = secrets.token_urlsafe(48)
        set_setting("runtime_jwt_secret", stored)
    return stored


def get_mt5_bridge_token() -> str:
    stored = get_setting("mt5_bridge_token", "")
    if stored:
        return stored
    if settings.mt5_bridge_token:
        return settings.mt5_bridge_token
    generated = "tlab_mt5_" + secrets.token_urlsafe(24)
    set_setting("mt5_bridge_token", generated)
    return generated


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iters_s, salt, digest_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), int(iters_s))
        return hmac.compare_digest(dk.hex(), digest_hex)
    except Exception:
        return False


def create_access_token(user: dict[str, Any]) -> str:
    now = int(time.time())
    exp = now + max(1, settings.token_ttl_hours) * 3600
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": str(user["id"]),
        "username": user["username"],
        "display_name": user["display_name"],
        "role": user["role"],
        "tier": user["tier"],
        "iat": now,
        "exp": exp,
    }
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(get_jwt_secret().encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict[str, Any] | None:
    try:
        parts = token.strip().split(".")
        if len(parts) != 3:
            return None
        h_b64, p_b64, s_b64 = parts
        signing_input = f"{h_b64}.{p_b64}".encode("ascii")
        expected_sig = hmac.new(get_jwt_secret().encode("utf-8"), signing_input, hashlib.sha256).digest()
        actual_sig = _b64url_decode(s_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        payload = json.loads(_b64url_decode(p_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def has_admin_user() -> bool:
    conn = get_conn()
    cnt = conn.execute("SELECT COUNT(*) FROM users WHERE role = 'admin'").fetchone()[0]
    conn.close()
    return cnt > 0


def bootstrap_admin_from_env() -> None:
    """Create initial Boss Admin account ONLY when explicitly configured via env vars."""
    if has_admin_user():
        return
    if not (settings.admin_password or settings.admin_password_hash):
        return
    pw_hash = settings.admin_password_hash or hash_password(settings.admin_password)
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO users (username, display_name, email, role, tier, password_hash, is_active, created_at)
            VALUES (?, ?, ?, 'admin', 'boss', ?, 1, ?)
            """,
            (settings.admin_username.strip().lower(), "Boss Admin", "", pw_hash, now_iso),
        )
        conn.commit()
    except Exception:
        pass
    finally:
        conn.close()


def get_user_by_id(user_id: int) -> dict[str, Any] | None:
    conn = get_conn()
    row = conn.execute(
        "SELECT id, username, display_name, email, role, tier, is_active, created_at, last_login_at FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    conn.close()
    return dict(row) if row else None


def get_current_user_optional(authorization: str | None = Header(default=None)) -> dict[str, Any] | None:
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    token = authorization[7:].strip()
    payload = decode_access_token(token)
    if not payload:
        return None
    user = get_user_by_id(int(payload["sub"]))
    if not user or not user.get("is_active"):
        return None
    return user


def require_auth(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    user = get_current_user_optional(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="กรุณาเข้าสู่ระบบก่อนใช้งานส่วนนี้ (Authentication Required)")
    return user


def require_admin(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    user = require_auth(authorization)
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="สิทธิ์ไม่เพียงพอ — เฉพาะ Boss Admin เท่านั้น (Admin Only)")
    return user
