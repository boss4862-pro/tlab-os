// Sends a notification to the desk's Telegram chat.
// Callers: a signed-in admin (back office) or an automation holding TLAB_SYNC_SECRET.
import { requireAdmin } from '../_shared/db.ts';
import { HttpError, json, readJson, requireMethod, requireSharedSecret, serve } from '../_shared/http.ts';
import { escapeHtml, sendTelegram } from '../_shared/telegram.ts';

serve(async (req) => {
  requireMethod(req, 'POST');
  const secret = req.headers.get('x-tlab-sync-secret');
  if (secret !== null) await requireSharedSecret(secret, 'TLAB_SYNC_SECRET');
  else await requireAdmin(req);

  const body = await readJson(req);
  const message = String(body.message || '').trim() || 'TLaB OS เชื่อมต่อ Telegram สำเร็จ';
  if (message.length > 3500) throw new HttpError(413, 'ข้อความยาวเกินไป');
  const res = await sendTelegram(escapeHtml(message));
  return json(res, res.ok ? 200 : 502);
});
