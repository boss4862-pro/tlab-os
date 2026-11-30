import httpx
from typing import Any
from backend.config import settings
from backend.database import get_setting


def get_telegram_credentials() -> tuple[str, str]:
    token = get_setting("telegram_bot_token", settings.telegram_bot_token)
    chat_id = get_setting("telegram_chat_id", settings.telegram_chat_id)
    return token.strip(), chat_id.strip()


async def send_telegram_alert(message: str, parse_mode: str = "HTML") -> dict[str, Any]:
    token, chat_id = get_telegram_credentials()
    if not token or not chat_id:
        return {
            "ok": False,
            "configured": False,
            "message": "ยังไม่ได้ตั้งค่า TELEGRAM_BOT_TOKEN หรือ TELEGRAM_CHAT_ID (ตั้งค่าได้ที่แท็บ Connectors & MCP Hub)",
        }

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(
                url,
                json={
                    "chat_id": chat_id,
                    "text": message,
                    "parse_mode": parse_mode,
                    "disable_web_page_preview": True,
                },
            )
            data = resp.json()
            return {
                "ok": bool(data.get("ok")),
                "configured": True,
                "status_code": resp.status_code,
                "message": "ส่งแจ้งเตือนเข้า Telegram สำเร็จ!" if data.get("ok") else str(data.get("description", "Telegram error")),
            }
    except Exception as exc:
        return {
            "ok": False,
            "configured": True,
            "message": f"ส่งไม่สำเร็จ: {exc}",
        }
