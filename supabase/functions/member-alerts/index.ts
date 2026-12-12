// Authenticated member alert webhook test & dispatch proxy (avoids browser CORS limits on Discord/Webhooks).
// POST { action: 'test' | 'price_alert', channel: 'discord' | 'webhook', url: string, message?: string }
import { bearer, HttpError, json, readJson, requireMethod, serve } from '../_shared/http.ts';
import { serviceClient } from '../_shared/db.ts';

function validateWebhookUrl(raw: string, channel: 'discord' | 'webhook'): string {
  const s = String(raw || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(s);
  } catch {
    throw new HttpError(400, 'รูปแบบ Webhook URL ไม่ถูกต้อง');
  }
  if (parsed.protocol !== 'https:') {
    throw new HttpError(400, 'Webhook URL ต้องใช้ HTTPS เท่านั้น');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new HttpError(400, 'ไม่อนุญาตให้ส่งไปยังปลายทางเครือข่ายภายใน');
  }
  if (channel === 'discord' && !['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com'].includes(host)) {
    throw new HttpError(400, 'Discord Webhook ต้องเป็นลิงก์จาก discord.com เท่านั้น');
  }
  return parsed.toString();
}

serve(async (req) => {
  requireMethod(req, 'POST');
  const token = bearer(req);
  if (!token) {
    throw new HttpError(401, 'กรุณาเข้าสู่ระบบสมาชิกก่อนทดสอบส่งแจ้งเตือน');
  }

  const db = serviceClient();
  const { data: userData, error: userErr } = await db.auth.getUser(token);
  if (userErr || !userData?.user) {
    throw new HttpError(401, 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  }

  const body = await readJson(req, 16 * 1024);
  const channel = body.channel === 'discord' ? 'discord' : 'webhook';
  const targetUrl = validateWebhookUrl(String(body.url || ''), channel);
  const msg = String(body.message || 'ทดสอบระบบแจ้งเตือน TLaB Gold สำเร็จ — ช่องทางนี้พร้อมรับแจ้งเตือนระดับราคาและแผนเทรดแล้ว').slice(0, 600);

  const payload =
    channel === 'discord'
      ? {
          username: 'TLaB Gold Alerts',
          embeds: [
            {
              title: 'TRADE LIKE A BOSS · แจ้งเตือนระดับราคา',
              description: msg,
              color: 11041556,
              footer: { text: 'tlabgold.com · ข้อมูลประกอบการตัดสินใจ ไม่ใช่คำแนะนำการลงทุน' },
              timestamp: new Date().toISOString(),
            },
          ],
        }
      : {
          source: 'tlabgold.com',
          event: String(body.action || 'price_alert'),
          message: msg,
          price: body.price ?? null,
          label: body.label ?? null,
          timestamp: new Date().toISOString(),
        };

  const res = await fetch(targetUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    const errTxt = (await res.text().catch(() => '')).slice(0, 160);
    throw new HttpError(502, `ปลายทางตอบกลับ HTTP ${res.status}: ${errTxt || 'ส่งไม่สำเร็จ'}`);
  }

  return json({ ok: true, channel, status: res.status });
});