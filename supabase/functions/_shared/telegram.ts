/** Sends to the chat configured in Supabase secrets. The token never leaves the server. */
export async function sendTelegram(html: string): Promise<{ ok: boolean; message: string }> {
  const token = (Deno.env.get('TELEGRAM_BOT_TOKEN') || '').trim();
  const chatId = (Deno.env.get('TELEGRAM_CHAT_ID') || '').trim();
  if (!token || !chatId) return { ok: false, message: 'ยังไม่ได้ตั้ง TELEGRAM_BOT_TOKEN และ TELEGRAM_CHAT_ID ใน Supabase' };
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: html.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => null);
    return j?.ok
      ? { ok: true, message: 'ส่งเข้า Telegram แล้ว' }
      : { ok: false, message: `Telegram ตอบกลับ: ${String(j?.description || r.status)}` };
  } catch {
    return { ok: false, message: 'เชื่อมต่อ Telegram ไม่สำเร็จ' };
  }
}

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
