import os
from pathlib import Path
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.getenv("TLAB_DB_PATH", str(BASE_DIR / "tlab_os.db")))


def _parse_origins() -> list[str]:
    raw = os.getenv(
        "TLAB_ALLOWED_ORIGINS",
        "https://boss4862-pro.github.io,http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000",
    )
    return [o.strip() for o in raw.split(",") if o.strip()]


class Settings(BaseModel):
    app_name: str = "Trade Like a Boss (TLaB OS)"
    version: str = "2.0.0"
    # Secrets MUST come from environment variables or runtime-generated DB keys (never hardcoded defaults)
    api_secret: str = os.getenv("TLAB_API_SECRET", "")
    calc_signing_key: str = os.getenv("TLAB_CALC_SIGNING_KEY", "")
    mt5_bridge_token: str = os.getenv("TLAB_MT5_TOKEN", "")
    admin_username: str = os.getenv("TLAB_ADMIN_USERNAME", "boss")
    admin_password: str = os.getenv("TLAB_ADMIN_PASSWORD", "")
    admin_password_hash: str = os.getenv("TLAB_ADMIN_PASSWORD_HASH", "")
    setup_token: str = os.getenv("TLAB_SETUP_TOKEN", "")  # empty = web admin setup disabled
    token_ttl_hours: int = int(os.getenv("TLAB_TOKEN_TTL_HOURS", "168"))  # 7 days
    allowed_origins: list[str] = _parse_origins()
    # External integrations (server-side only — never exposed in public JS bundle)
    fred_api_key: str = os.getenv("FRED_API_KEY", "")
    telegram_bot_token: str = os.getenv("TELEGRAM_BOT_TOKEN", "")
    telegram_chat_id: str = os.getenv("TELEGRAM_CHAT_ID", "")
    apps_script_v308_url: str = os.getenv("TLAB_APPS_SCRIPT_V308_URL", "")
    apps_script_webhook_secret: str = os.getenv("TLAB_APPS_SCRIPT_SECRET", "")
    cme_api_key: str = os.getenv("CME_API_KEY", "")
    databento_api_key: str = os.getenv("DATABENTO_API_KEY", "")
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    host: str = os.getenv("TLAB_HOST", "0.0.0.0")
    port: int = int(os.getenv("TLAB_PORT", "8000"))


settings = Settings()
