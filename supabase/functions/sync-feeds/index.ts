// Receives the market/plan sync (three analysis rounds a day) and stores it for the web app.
// Auth: header x-tlab-sync-secret = secret TLAB_SYNC_SECRET.
import { serviceClient } from '../_shared/db.ts';
import { HttpError, json, readJson, requireMethod, requireSharedSecret, serve } from '../_shared/http.ts';
import { findBlockedWording } from '../_shared/safety.ts';

const FEED_KEYS = ['market_state', 'morning_intel', 'calendar', 'macro_snapshot', 'liquidity_map', 'smart_money', 'daily_history', 'news_wire', 'video_briefs', 'desk_levels', 'round_history', 'plan_results', 'news_impact_stats'];
const ROUNDS = ['morning', 'london', 'postnews'];

serve(async (req) => {
  requireMethod(req, 'POST');
  await requireSharedSecret(req.headers.get('x-tlab-sync-secret') || '', 'TLAB_SYNC_SECRET');
  const body = await readJson(req, 3 * 1024 * 1024);
  const now = new Date().toISOString();

  const feeds = Object.entries((body.feeds ?? {}) as Record<string, any>).map(([key, payload]) => {
    if (!FEED_KEYS.includes(key)) throw new HttpError(400, `ไม่รู้จักฟีด ${key}`);
    if (payload === null || typeof payload !== 'object') throw new HttpError(400, `ฟีด ${key} ต้องเป็น object หรือ array`);
    if (key === 'calendar' && !(Array.isArray(payload) && payload.length)) throw new HttpError(400, 'calendar ว่าง ไม่บันทึกทับของเดิม');
    const hit = findBlockedWording(payload);
    if (hit) throw new HttpError(422, `ฟีด ${key} มีคำที่ห้ามเผยแพร่`);
    const asOf = String((payload as any).updated_at_ict || (payload as any).generated_at_ict || (payload as any).updated_at || '');
    return { key, payload, as_of: asOf.slice(0, 60), updated_at: now };
  });

  const plans = (Array.isArray(body.plans) ? body.plans : []).map((p: any) => {
    if (!ROUNDS.includes(p?.round) || !/^\d{4}-\d{2}-\d{2}$/.test(String(p?.plan_date)) || !p.payload || typeof p.payload !== 'object') {
      throw new HttpError(400, 'แผนต้องมี plan_date (YYYY-MM-DD), round และ payload');
    }
    if (findBlockedWording(p.payload)) throw new HttpError(422, `แผนรอบ ${p.round} มีคำที่ห้ามเผยแพร่`);
    return { plan_date: p.plan_date, round: p.round, payload: p.payload, updated_at: now };
  });

  if (!feeds.length && !plans.length) throw new HttpError(400, 'ไม่มีข้อมูลให้บันทึก');
  const db = serviceClient();
  if (feeds.length) {
    const { error } = await db.from('market_feeds').upsert(feeds, { onConflict: 'key' });
    if (error) throw new HttpError(500, `บันทึกฟีดไม่สำเร็จ: ${error.message}`);
  }
  if (plans.length) {
    const { error } = await db.from('trade_plans').upsert(plans, { onConflict: 'plan_date,round' });
    if (error) throw new HttpError(500, `บันทึกแผนไม่สำเร็จ: ${error.message}`);
  }
  return json({ ok: true, feeds: feeds.map((f) => f.key), plans: plans.map((p: any) => `${p.plan_date}:${p.round}`) });
});
