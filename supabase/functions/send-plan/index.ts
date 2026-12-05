// Forwards a PLAN| or SWITCH| line from the back office to Apps Script Trading Bridge v3.08.
// Auth: signed-in admin. Secrets: TLAB_APPS_SCRIPT_V308_URL, TLAB_APPS_SCRIPT_SECRET.
import { requireAdmin } from '../_shared/db.ts';
import { HttpError, json, readJson, requireEnv, requireMethod, serve } from '../_shared/http.ts';
import { escapeHtml, sendTelegram } from '../_shared/telegram.ts';

serve(async (req) => {
  requireMethod(req, 'POST');
  await requireAdmin(req);
  const body = await readJson(req);
  const pipe = String(body.pipe_line || '').trim();
  if (!/^(PLAN|SWITCH)\|/.test(pipe) || pipe.length > 600 || pipe.split('|').length < 12 || /[\r\n]/.test(pipe)) {
    throw new HttpError(400, 'รูปแบบคำสั่ง PLAN| หรือ SWITCH| ไม่ถูกต้อง');
  }
  const appsUrl = requireEnv('TLAB_APPS_SCRIPT_V308_URL');
  if (!appsUrl.startsWith('https://script.google.com/')) throw new HttpError(503, 'TLAB_APPS_SCRIPT_V308_URL ต้องเป็นลิงก์ script.google.com');
  const secret = requireEnv('TLAB_APPS_SCRIPT_SECRET');
  const playbook = String(body.playbook || '').slice(0, 40);
  const spot = Number(body.spot_price) || 0;

  let status = 0;
  let preview = '';
  try {
    const r = await fetch(appsUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret,
        source: 'TLaB_OS_Admin',
        status: 'Pending',
        pipe_line: pipe,
        playbook,
        regime: String(body.regime || '').slice(0, 40),
        spot_price: spot,
      }),
      signal: AbortSignal.timeout(15000),
    });
    status = r.status;
    preview = (await r.text()).slice(0, 160);
  } catch {
    throw new HttpError(502, 'เชื่อมต่อ Apps Script v3.08 ไม่สำเร็จ');
  }
  const ok = status >= 200 && status < 300;
  if (ok && body.notify_telegram) {
    await sendTelegram(`<b>TLaB OS Admin → Trading Bridge v3.08</b>\nPlaybook: ${escapeHtml(playbook || 'Manual')} | Spot: ${spot}\n<code>${escapeHtml(pipe.slice(0, 140))}</code>`);
  }
  return json({ ok, status_code: status, message: `Trading Bridge v3.08 ตอบกลับ (${status}): ${preview}` }, ok ? 200 : 502);
});
