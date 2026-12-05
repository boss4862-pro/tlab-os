// MT5 heartbeat and plan pickup. Auth: secret MT5_TOKEN, sent as x-mt5-token, Bearer, or body.token.
//   POST /mt5-bridge/heartbeat          -> stores telemetry, returns queued plans
//   POST /mt5-bridge/ack-plan/{id}?status=EXECUTED|REJECTED
// The production trading pipe is still Apps Script Trading Bridge v3.08.
import { serviceClient } from '../_shared/db.ts';
import { bearer, HttpError, json, readJson, requireMethod, requireSharedSecret, serve } from '../_shared/http.ts';

const PLAN_TTL_HOURS = 12;

const num = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

serve(async (req) => {
  requireMethod(req, 'POST');
  const url = new URL(req.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const action = parts[parts.indexOf('mt5-bridge') + 1] || 'heartbeat';
  const body = await readJson(req);
  await requireSharedSecret(req.headers.get('x-mt5-token') || bearer(req) || String(body.token || ''), 'MT5_TOKEN');
  const db = serviceClient();

  if (action === 'ack-plan') {
    const id = Number(parts[parts.indexOf('ack-plan') + 1] || body.id);
    const status = String(url.searchParams.get('status') || body.status || 'EXECUTED').toUpperCase();
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'ไม่พบหมายเลขแผน');
    if (!['EXECUTED', 'REJECTED', 'CANCELLED'].includes(status)) throw new HttpError(400, 'สถานะไม่ถูกต้อง');
    const { data, error } = await db
      .from('mt5_signals')
      .update({ status, acked_at: new Date().toISOString() })
      .eq('id', id)
      .eq('status', 'QUEUED_FOR_MT5')
      .select('id');
    if (error) throw new HttpError(500, error.message);
    if (!data?.length) throw new HttpError(404, 'ไม่พบแผนที่รออยู่');
    return json({ ok: true, plan_id: id, status });
  }

  if (action !== 'heartbeat') throw new HttpError(404, 'ไม่รู้จักคำสั่ง');
  const equity = num(body.equity);
  const balance = num(body.balance);
  if (equity <= 0 && balance <= 0) throw new HttpError(400, 'ต้องส่ง balance และ equity');

  const { data: prev } = await db.from('mt5_telemetry').select('peak_equity, day_start_equity, day_start_date').eq('id', 1).maybeSingle();
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // Thai trading day
  const sameDay = prev?.day_start_date === today;
  const dayStart = num(body.day_start_equity) || (sameDay ? num(prev?.day_start_equity) : equity);
  const { error: upErr } = await db.from('mt5_telemetry').upsert({
    id: 1,
    account_id: String(body.account_id || '').slice(0, 60),
    broker: String(body.broker || '').slice(0, 80),
    balance,
    equity,
    day_start_equity: dayStart,
    day_start_date: today,
    peak_equity: Math.max(num(prev?.peak_equity), equity),
    floating_pnl: num(body.floating_pnl),
    open_positions: Math.max(0, Math.trunc(num(body.open_positions))),
    gold_spread_points: body.gold_spread_points === undefined ? null : num(body.gold_spread_points),
    consecutive_losses: Math.max(0, Math.trunc(num(body.consecutive_losses))),
    last_heartbeat: new Date().toISOString(),
  });
  if (upErr) throw new HttpError(500, upErr.message);

  // An old plan must never be executed late.
  const cutoff = new Date(Date.now() - PLAN_TTL_HOURS * 3600_000).toISOString();
  await db.from('mt5_signals').update({ status: 'EXPIRED' }).eq('status', 'QUEUED_FOR_MT5').lt('created_at', cutoff);
  const { data: queued, error } = await db
    .from('mt5_signals')
    .select('id, symbol, order_type, entry_price, sl_price, tp1_price, tp2_price, lots, risk_usd, confluence_score, firewall_status, status, created_at')
    .eq('status', 'QUEUED_FOR_MT5')
    .order('id', { ascending: true });
  if (error) throw new HttpError(500, error.message);
  return json({ ok: true, queued_plans: queued ?? [] });
});
