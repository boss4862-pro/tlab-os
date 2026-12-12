// Real community sentiment voting per trading plan round (backed by public.plan_votes).
// GET  ?plan_id=2026-12-12:morning -> { ok, plan_id, bull, bear, wait, total }
// POST { plan_id, side: 'bull'|'bear'|'wait', client_id? } -> upserts vote and returns live tally.
import { serviceClient } from '../_shared/db.ts';
import { HttpError, json, readJson, serve } from '../_shared/http.ts';

const VALID_SIDES = new Set(['bull', 'bear', 'wait']);

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function getSummary(db: ReturnType<typeof serviceClient>, planId: string) {
  const { data, error } = await db.rpc('get_plan_vote_summary', { p_plan_id: planId });
  if (error) throw new HttpError(500, `อ่านผลโหวตไม่สำเร็จ: ${error.message}`);
  const row = (data || {}) as Record<string, unknown>;
  const bull = Number(row.bull || 0);
  const bear = Number(row.bear || 0);
  const wait = Number(row.wait || 0);
  const total = Number(row.total || bull + bear + wait);
  return { plan_id: planId, bull, bear, wait, total };
}

serve(async (req) => {
  const db = serviceClient();
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const planId = String(url.searchParams.get('plan_id') || '').trim();
    if (!/^[A-Za-z0-9:_-]{4,64}$/.test(planId)) {
      throw new HttpError(400, 'plan_id ไม่ถูกต้อง');
    }
    const summary = await getSummary(db, planId);
    return json({ ok: true, ...summary });
  }

  if (req.method === 'POST') {
    const body = await readJson(req, 16 * 1024);
    const planId = String(body.plan_id || '').trim();
    const side = String(body.side || '').trim().toLowerCase();
    const clientId = String(body.client_id || '').trim().slice(0, 64);

    if (!/^[A-Za-z0-9:_-]{4,64}$/.test(planId)) {
      throw new HttpError(400, 'plan_id ไม่ถูกต้อง');
    }
    if (!VALID_SIDES.has(side)) {
      throw new HttpError(400, 'ตัวเลือกโหวตต้องเป็น bull, bear หรือ wait');
    }

    const fwd = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'anon';
    const ip = fwd.split(',')[0].trim();
    const ua = (req.headers.get('user-agent') || '').slice(0, 80);
    const voterHash = await sha256Hex(`${planId}|${clientId || ip}|${ip}|${ua}`);

    const { error } = await db
      .from('plan_votes')
      .upsert({ plan_id: planId, voter_hash: voterHash, side }, { onConflict: 'plan_id,voter_hash' });

    if (error) throw new HttpError(500, `บันทึกโหวตไม่สำเร็จ: ${error.message}`);
    const summary = await getSummary(db, planId);
    return json({ ok: true, voted: side, ...summary });
  }

  throw new HttpError(405, 'Method not allowed');
});