import os
from pathlib import Path
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.getenv("TLAB_DB_PATH", str(BASE_DIR / "tlab_os.db")))


class Settings(BaseModel):
    app_name: str = "Trade Like a Boss (TLaB OS)"
    version: str = "1.0.0"
    api_secret: str = os.getenv("TLAB_API_SECRET", "tlab_live_boss_key_2026")
    calc_signing_key: str = os.getenv("TLAB_CALC_SIGNING_KEY", "tlab_deterministic_hmac_key_v1")
    mt5_bridge_token: str = os.getenv("TLAB_MT5_TOKEN", "tlab_mt5_bridge_secret_2026")
    telegram_bot_token: str = os.getenv("TELEGRAM_BOT_TOKEN", "")
    telegram_chat_id: str = os.getenv("TELEGRAM_CHAT_ID", "")
    cme_api_key: str = os.getenv("CME_API_KEY", "")
    databento_api_key: str = os.getenv("DATABENTO_API_KEY", "")
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    anthropic_api_key: str = os.getenv("ANTHROPIC_API_KEY", "")
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    host: str = os.getenv("TLAB_HOST", "0.0.0.0")
    port: int = int(os.getenv("TLAB_PORT", "8000"))


settings = Settings()
