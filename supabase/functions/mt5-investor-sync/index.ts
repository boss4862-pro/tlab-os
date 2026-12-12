// Secure MT5 Investor Password Auto-Sync & Verified Portfolio Edge Function
// User Actions (JWT): connect, sync-now, disconnect, status, update-settings, update-trade-meta
// Worker Actions (x-mt5-worker-secret): worker-heartbeat, worker-claim, worker-progress, worker-complete, worker-fail
import { serviceClient } from '../_shared/db.ts';
import { bearer, HttpError, json, readJson, requireEnv, requireMethod, requireSharedSecret, serve } from '../_shared/http.ts';

const MAX_ACCOUNTS_PER_USER = 5;
const SYNC_COOLDOWN_MS = 30_000;
const STALE_JOB_MS = 3 * 60_000;

const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

function maskLogin(login: number): string {
  const s = String(login);
  if (s.length <= 4) return '****';
  return `${'*'.repeat(Math.max(2, s.length - 4))}${s.slice(-4)}`;
}

function makeSlug(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return 'tlab-' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getVaultCryptoKey(): Promise<CryptoKey> {
  const dedicated = (Deno.env.get('MT5_VAULT_KEY') || '').trim();
  let material = dedicated;
  if (!material) {
    // Domain-separated key derivation from existing server-only secrets so vault works immediately out of the box
    const mt5Tok = (Deno.env.get('MT5_TOKEN') || '').trim();
    const svcKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEYS') || '').trim();
    if (mt5Tok.length >= 24 && svcKey.length >= 24) {
      material = `tlab-mt5-investor-vault-v1:${mt5Tok}:${svcKey}`;
    } else {
      material = requireEnv('MT5_VAULT_KEY');
    }
  }
  if (material.length < 24) {
    throw new HttpError(503, 'MT5_VAULT_KEY สั้นเกินไป (ต้องมีอย่างน้อย 24 ตัวอักษร)');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptPassword(plaintext: string): Promise<{ encrypted_password: string; iv: string }> {
  const key = await getVaultCryptoKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded));
  return {
    encrypted_password: toBase64(cipher),
    iv: toBase64(iv),
  };
}

async function decryptPassword(encrypted_password: string, ivB64: string): Promise<string> {
  const key = await getVaultCryptoKey();
  const iv = fromBase64(ivB64);
  const cipher = fromBase64(encrypted_password);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return new TextDecoder().decode(plainBuf);
}

async function requireMember(req: Request) {
  const token = bearer(req);
  if (!token) throw new HttpError(401, 'กรุณาเข้าสู่ระบบสมาชิกก่อนเชื่อมต่อ MT5');
  const db = serviceClient();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) throw new HttpError(401, 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  return { db, user: data.user };
}

serve(async (req) => {
  requireMethod(req, 'POST');
  // Worker completes can carry up to ~1.5 MB of trade history JSON
  const body = await readJson(req, 2 * 1024 * 1024);
  const action = String(body.action || '').trim();

  // -------------------------------------------------------------------------
  // WORKER ACTIONS (authenticated with MT5_WORKER_SECRET)
  // -------------------------------------------------------------------------
  if (action.startsWith('worker-')) {
    const supplied = req.headers.get('x-mt5-worker-secret') || bearer(req) || String(body.worker_secret || '');
    const secretEnv = (Deno.env.get('MT5_WORKER_SECRET') || '').trim() ? 'MT5_WORKER_SECRET' : 'MT5_TOKEN';
    await requireSharedSecret(supplied, secretEnv);
    const db = serviceClient();
    const workerId = String(body.worker_id || 'tlab-mt5-worker').slice(0, 64);

    if (action === 'worker-heartbeat') {
      const version = String(body.version || '1.0.0').slice(0, 24);
      const jobsProcessed = Math.max(0, Math.trunc(num(body.jobs_processed)));
      const { error: hbErr } = await db.from('mt5_worker_heartbeats').upsert({
        worker_id: workerId,
        status: 'online',
        version,
        jobs_processed: jobsProcessed,
        last_seen_at: new Date().toISOString(),
      });
      if (hbErr) throw new HttpError(500, hbErr.message);

      // Auto-enqueue periodic sync jobs for connected accounts past their sync_interval_min
      const { data: conns } = await db
        .from('mt5_connections')
        .select('id, user_id, sync_interval_min, last_synced_at, status')
        .eq('status', 'connected')
        .limit(50);

      let queuedAuto = 0;
      const nowMs = Date.now();
      for (const c of conns ?? []) {
        const intervalMs = Math.max(5, num(c.sync_interval_min, 15)) * 60_000;
        const lastMs = c.last_synced_at ? Date.parse(c.last_synced_at) : 0;
        if (nowMs - lastMs < intervalMs) continue;

        const { data: activeJobs } = await db
          .from('mt5_sync_jobs')
          .select('id')
          .eq('connection_id', c.id)
          .in('status', ['pending', 'running'])
          .limit(1);
        if (activeJobs?.length) continue;

        const { data: hasSecret } = await db
          .from('mt5_connection_secrets')
          .select('connection_id')
          .eq('connection_id', c.id)
          .maybeSingle();
        if (!hasSecret) continue;

        await db.from('mt5_sync_jobs').insert({
          connection_id: c.id,
          user_id: c.user_id,
          status: 'pending',
          stage: 'queued',
          progress_pct: 5,
        });
        queuedAuto++;
      }

      return json({ ok: true, queued_auto: queuedAuto });
    }

    if (action === 'worker-claim') {
      // Recover any stale running jobs older than STALE_JOB_MS
      const staleCutoff = new Date(Date.now() - STALE_JOB_MS).toISOString();
      await db
        .from('mt5_sync_jobs')
        .update({ status: 'failed', stage: 'error', error_message: 'หมดเวลาเชื่อมต่อเซิร์ฟเวอร์ MT5 กรุณาลองซิงก์ใหม่', finished_at: new Date().toISOString() })
        .eq('status', 'running')
        .lt('started_at', staleCutoff);

      const { data: pendingJobs, error: qErr } = await db
        .from('mt5_sync_jobs')
        .select('id, connection_id, user_id')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(1);
      if (qErr) throw new HttpError(500, qErr.message);
      if (!pendingJobs?.length) return json({ ok: true, job: null });

      const target = pendingJobs[0];
      const { data: claimed, error: cErr } = await db
        .from('mt5_sync_jobs')
        .update({
          status: 'running',
          stage: 'connecting',
          progress_pct: 15,
          worker_id: workerId,
          started_at: new Date().toISOString(),
        })
        .eq('id', target.id)
        .eq('status', 'pending')
        .select('id, connection_id, user_id')
        .maybeSingle();
      if (cErr || !claimed) return json({ ok: true, job: null });

      const { data: conn } = await db
        .from('mt5_connections')
        .select('id, login_number, server_name, days_back, account_label')
        .eq('id', claimed.connection_id)
        .maybeSingle();

      const { data: secretRow } = await db
        .from('mt5_connection_secrets')
        .select('encrypted_password, iv')
        .eq('connection_id', claimed.connection_id)
        .maybeSingle();

      if (!conn || !secretRow) {
        await db
          .from('mt5_sync_jobs')
          .update({ status: 'failed', stage: 'error', error_message: 'ไม่พบข้อมูลรหัสผ่านที่เข้ารหัส กรุณาเชื่อมต่อบัญชีใหม่', finished_at: new Date().toISOString() })
          .eq('id', claimed.id);
        return json({ ok: true, job: null });
      }

      const investorPassword = await decryptPassword(secretRow.encrypted_password, secretRow.iv);
      await db.from('mt5_connections').update({ status: 'syncing', status_message: 'กำลังเชื่อมต่อเซิร์ฟเวอร์ MT5...' }).eq('id', conn.id);

      return json({
        ok: true,
        job: {
          job_id: claimed.id,
          connection_id: conn.id,
          user_id: claimed.user_id,
          login: conn.login_number,
          server: conn.server_name,
          investor_password: investorPassword,
          days_back: conn.days_back || 365,
        },
      });
    }

    if (action === 'worker-progress') {
      const jobId = Math.trunc(num(body.job_id));
      const stage = String(body.stage || 'fetching_history').slice(0, 60);
      const progress = Math.max(0, Math.min(99, Math.trunc(num(body.progress_pct, 50))));
      const message = String(body.message || '').slice(0, 300);
      if (jobId > 0) {
        await db.from('mt5_sync_jobs').update({ stage, progress_pct: progress }).eq('id', jobId);
      }
      if (body.connection_id && message) {
        await db.from('mt5_connections').update({ status_message: message }).eq('id', String(body.connection_id));
      }
      return json({ ok: true });
    }

    if (action === 'worker-fail') {
      const jobId = Math.trunc(num(body.job_id));
      const connectionId = String(body.connection_id || '');
      const errorMsg = String(body.error_message || 'เชื่อมต่อ MT5 ไม่สำเร็จ กรุณาตรวจสอบเลขบัญชี รหัส Investor Password และชื่อ Server').slice(0, 400);
      if (jobId > 0) {
        await db
          .from('mt5_sync_jobs')
          .update({ status: 'failed', stage: 'error', progress_pct: 100, error_message: errorMsg, finished_at: new Date().toISOString() })
          .eq('id', jobId);
      }
      if (connectionId) {
        await db
          .from('mt5_connections')
          .update({ status: 'error', status_message: errorMsg })
          .eq('id', connectionId);
      }
      return json({ ok: true });
    }

    if (action === 'worker-complete') {
      const jobId = Math.trunc(num(body.job_id));
      const connectionId = String(body.connection_id || '');
      const userId = String(body.user_id || '');
      if (!connectionId || !userId) throw new HttpError(400, 'ข้อมูล job ไม่ครบถ้วน');

      // HARD SECURITY GUARD: Reject Master Password immediately & wipe encrypted secret!
      if (body.master_password_detected === true) {
        await db.from('mt5_connection_secrets').delete().eq('connection_id', connectionId);
        const warnMsg =
          'ตรวจพบรหัสผ่านแบบ Master Password (สั่งเทรดได้) ระบบได้ลบรหัสผ่านทิ้งทันทีเพื่อความปลอดภัยสูงสุด กรุณากรอกเฉพาะ Investor Password (รหัสดูอย่างเดียว)';
        await db
          .from('mt5_connections')
          .update({ status: 'error', is_readonly_verified: false, status_message: warnMsg })
          .eq('id', connectionId);
        if (jobId > 0) {
          await db
            .from('mt5_sync_jobs')
            .update({ status: 'failed', stage: 'error', progress_pct: 100, error_message: warnMsg, finished_at: new Date().toISOString() })
            .eq('id', jobId);
        }
        return json({ ok: true, rejected_master_password: true });
      }

      const acct = body.account || {};
      const trades = Array.isArray(body.trades) ? body.trades : [];
      const positions = Array.isArray(body.open_positions) ? body.open_positions : [];
      const snapshots = Array.isArray(body.equity_snapshots) ? body.equity_snapshots : [];

      // Preserve user's manual notes / tags / emotions / followed_plan on already synced trades
      const existingMeta = new Map<string, any>();
      if (trades.length > 0) {
        const { data: oldRows } = await db
          .from('journal_trades')
          .select('ticket, setup_tag, followed_plan, notes, risk_usd, emotion_pre, emotion_post, mistake_tag')
          .eq('connection_id', connectionId)
          .limit(5000);
        for (const r of oldRows ?? []) {
          if (r.ticket) existingMeta.set(String(r.ticket), r);
        }
      }

      // Upsert closed trades in chunks of 250
      const tradeRows = trades.slice(0, 3000).map((t: any) => {
        const ticket = String(t.ticket || '').slice(0, 64);
        const prev = existingMeta.get(ticket);
        const riskUsd = prev && num(prev.risk_usd) > 0 ? num(prev.risk_usd) : num(t.risk_usd);
        const netPnl = num(t.pnl);
        const rMult = riskUsd > 0 ? +(netPnl / riskUsd).toFixed(2) : num(t.r_multiple);
        return {
          user_id: userId,
          connection_id: connectionId,
          ticket,
          symbol: String(t.symbol || 'XAUUSD').toUpperCase().slice(0, 20),
          side: String(t.side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
          lots: Math.max(0.001, num(t.lots, 0.01)),
          entry_price: num(t.entry_price),
          exit_price: num(t.exit_price),
          sl_price: num(t.sl_price),
          tp_price: num(t.tp_price),
          pnl: netPnl,
          commission: num(t.commission),
          swap: num(t.swap),
          pips: num(t.pips),
          r_multiple: rMult,
          risk_usd: riskUsd,
          duration_sec: Math.max(0, Math.trunc(num(t.duration_sec))),
          magic: Math.trunc(num(t.magic)),
          comment: String(t.comment || '').slice(0, 200),
          session: String(t.session || 'NY').slice(0, 24),
          setup_tag: prev?.setup_tag || String(t.setup_tag || 'MT5_AUTO').slice(0, 48),
          followed_plan: prev ? Boolean(prev.followed_plan) : true,
          notes: prev?.notes || '',
          emotion_pre: prev?.emotion_pre || '',
          emotion_post: prev?.emotion_post || '',
          mistake_tag: prev?.mistake_tag || '',
          source: 'mt5_investor',
          opened_at: t.opened_at || null,
          closed_at: t.closed_at || new Date().toISOString(),
        };
      });

      for (let i = 0; i < tradeRows.length; i += 250) {
        const chunk = tradeRows.slice(i, i + 250);
        const { error: tErr } = await db
          .from('journal_trades')
          .upsert(chunk, { onConflict: 'connection_id,ticket' });
        if (tErr) throw new HttpError(500, `บันทึกประวัติเทรดไม่สำเร็จ: ${tErr.message}`);
      }

      // Replace live open positions for this connection
      await db.from('mt5_open_positions').delete().eq('connection_id', connectionId);
      if (positions.length > 0) {
        const posRows = positions.slice(0, 200).map((p: any) => ({
          connection_id: connectionId,
          user_id: userId,
          ticket: String(p.ticket || '').slice(0, 64),
          symbol: String(p.symbol || 'XAUUSD').toUpperCase().slice(0, 24),
          side: String(p.side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
          lots: Math.max(0.001, num(p.lots, 0.01)),
          open_price: num(p.open_price),
          current_price: num(p.current_price),
          sl_price: num(p.sl_price),
          tp_price: num(p.tp_price),
          swap: num(p.swap),
          profit: num(p.profit),
          opened_at: p.opened_at || new Date().toISOString(),
          comment: String(p.comment || '').slice(0, 200),
          magic: Math.trunc(num(p.magic)),
          updated_at: new Date().toISOString(),
        }));
        const { error: pErr } = await db.from('mt5_open_positions').insert(posRows);
        if (pErr) throw new HttpError(500, `บันทึกสถานะเปิดอยู่ไม่สำเร็จ: ${pErr.message}`);
      }

      // Upsert daily equity snapshots
      if (snapshots.length > 0) {
        const snapRows = snapshots.slice(0, 1500).map((s: any) => ({
          connection_id: connectionId,
          user_id: userId,
          snap_date: String(s.snap_date).slice(0, 10),
          balance: num(s.balance),
          equity: num(s.equity),
          net_deposit: num(s.net_deposit),
          daily_pnl: num(s.daily_pnl),
          cum_gain_pct: num(s.cum_gain_pct),
          drawdown_pct: num(s.drawdown_pct),
          trades_count: Math.max(0, Math.trunc(num(s.trades_count))),
        }));
        for (let i = 0; i < snapRows.length; i += 300) {
          const { error: sErr } = await db
            .from('mt5_equity_snapshots')
            .upsert(snapRows.slice(i, i + 300), { onConflict: 'connection_id,snap_date' });
          if (sErr) throw new HttpError(500, `บันทึกกราฟพอร์ตไม่สำเร็จ: ${sErr.message}`);
        }
      }

      const nowIso = new Date().toISOString();
      const { error: uErr } = await db
        .from('mt5_connections')
        .update({
          broker_name: String(acct.broker_name || acct.company || '').slice(0, 100),
          account_type: ['real', 'demo', 'contest'].includes(String(acct.account_type)) ? String(acct.account_type) : 'unknown',
          currency: String(acct.currency || 'USD').slice(0, 12),
          leverage: Math.max(1, Math.trunc(num(acct.leverage, 100))),
          balance: num(acct.balance),
          equity: num(acct.equity),
          floating_pnl: num(acct.floating_pnl),
          margin: num(acct.margin),
          margin_free: num(acct.margin_free),
          margin_level: num(acct.margin_level),
          initial_deposit: num(acct.initial_deposit),
          total_deposits: num(acct.total_deposits),
          total_withdrawals: num(acct.total_withdrawals),
          net_profit: num(acct.net_profit),
          gain_pct: num(acct.gain_pct),
          abs_gain_pct: num(acct.abs_gain_pct),
          max_drawdown_pct: num(acct.max_drawdown_pct),
          profit_factor: num(acct.profit_factor),
          sharpe_ratio: num(acct.sharpe_ratio),
          total_trades: Math.max(0, Math.trunc(num(acct.total_trades, tradeRows.length))),
          win_rate: num(acct.win_rate),
          is_readonly_verified: Boolean(acct.is_readonly_verified),
          status: 'connected',
          status_message: `ซิงก์สำเร็จ ${tradeRows.length} ออเดอร์ · ${positions.length} ไม้เปิดอยู่`,
          last_synced_at: nowIso,
        })
        .eq('id', connectionId);
      if (uErr) throw new HttpError(500, uErr.message);

      if (jobId > 0) {
        await db
          .from('mt5_sync_jobs')
          .update({
            status: 'completed',
            stage: 'done',
            progress_pct: 100,
            trades_synced: tradeRows.length,
            positions_synced: positions.length,
            finished_at: nowIso,
          })
          .eq('id', jobId);
      }

      return json({ ok: true, trades_synced: tradeRows.length, positions_synced: positions.length });
    }

    throw new HttpError(404, 'ไม่พบคำสั่ง worker ที่ร้องขอ');
  }

  // -------------------------------------------------------------------------
  // MEMBER ACTIONS (authenticated with Supabase User JWT)
  // -------------------------------------------------------------------------
  const { db, user } = await requireMember(req);

  if (action === 'status') {
    const [{ data: connections }, { data: jobs }, { data: positions }, { data: snapshots }, { data: workers }] = await Promise.all([
      db.from('mt5_connections').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
      db.from('mt5_sync_jobs').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(20),
      db.from('mt5_open_positions').select('*').eq('user_id', user.id).order('opened_at', { ascending: false }),
      db.from('mt5_equity_snapshots').select('*').eq('user_id', user.id).order('snap_date', { ascending: true }).limit(2000),
      db.from('mt5_worker_heartbeats').select('worker_id, status, version, last_seen_at, jobs_processed').order('last_seen_at', { ascending: false }).limit(5),
    ]);

    const nowMs = Date.now();
    const activeWorker = (workers ?? []).find((w: any) => w.last_seen_at && nowMs - Date.parse(w.last_seen_at) < 95_000);

    return json({
      ok: true,
      worker_online: Boolean(activeWorker),
      worker_last_seen: activeWorker?.last_seen_at || workers?.[0]?.last_seen_at || null,
      connections: connections ?? [],
      jobs: jobs ?? [],
      open_positions: positions ?? [],
      equity_snapshots: snapshots ?? [],
    });
  }

  if (action === 'connect') {
    const loginRaw = String(body.login || '').replace(/\D/g, '');
    const loginNum = Number(loginRaw);
    const serverName = String(body.server || '').trim().slice(0, 120);
    const investorPassword = String(body.investor_password || '');
    const accountLabel = String(body.account_label || `MT5 ${maskLogin(loginNum)}`).trim().slice(0, 80);
    const brokerName = String(body.broker_name || '').trim().slice(0, 100);
    const daysBack = Math.max(7, Math.min(3650, Math.trunc(num(body.days_back, 365))));

    if (!Number.isInteger(loginNum) || loginRaw.length < 4 || loginRaw.length > 14) {
      throw new HttpError(400, 'กรุณากรอกเลขบัญชี MT5 ให้ถูกต้อง (ตัวเลข 4-14 หลัก)');
    }
    if (serverName.length < 3 || !/^[A-Za-z0-9._\-\s]+$/.test(serverName)) {
      throw new HttpError(400, 'กรุณากรอกชื่อ Server MT5 ให้ถูกต้อง (เช่น TradeMaxGlobal-Live)');
    }
    if (investorPassword.length < 3 || investorPassword.length > 128) {
      throw new HttpError(400, 'กรุณากรอก Investor Password (ความยาว 3-128 ตัวอักษร)');
    }

    const { data: existingAll } = await db
      .from('mt5_connections')
      .select('id, server_name, login_number, share_slug')
      .eq('user_id', user.id);

    const matched = (existingAll ?? []).find((c: any) => c.server_name === serverName && Number(c.login_number) === loginNum);
    if (!matched && (existingAll?.length ?? 0) >= MAX_ACCOUNTS_PER_USER) {
      throw new HttpError(400, `เชื่อมต่อได้สูงสุด ${MAX_ACCOUNTS_PER_USER} บัญชีต่อสมาชิก กรุณาลบบัญชีเก่าก่อน`);
    }

    const encrypted = await encryptPassword(investorPassword);

    const { data: conn, error: cErr } = await db
      .from('mt5_connections')
      .upsert(
        {
          user_id: user.id,
          account_label: accountLabel,
          broker_name: brokerName,
          server_name: serverName,
          login_number: loginNum,
          login_masked: maskLogin(loginNum),
          days_back: daysBack,
          status: 'pending',
          status_message: 'เข้าคิวรอซิงก์จากเซิร์ฟเวอร์ MT5...',
          share_slug: matched?.share_slug || makeSlug(),
        },
        { onConflict: 'user_id,server_name,login_number' },
      )
      .select('*')
      .single();
    if (cErr || !conn) throw new HttpError(500, `บันทึกการเชื่อมต่อไม่สำเร็จ: ${cErr?.message || ''}`);

    const { error: sErr } = await db.from('mt5_connection_secrets').upsert({
      connection_id: conn.id,
      user_id: user.id,
      encrypted_password: encrypted.encrypted_password,
      iv: encrypted.iv,
      key_version: 1,
    });
    if (sErr) throw new HttpError(500, `เข้ารหัสรหัสผ่านไม่สำเร็จ: ${sErr.message}`);

    const { data: job, error: jErr } = await db
      .from('mt5_sync_jobs')
      .insert({
        connection_id: conn.id,
        user_id: user.id,
        status: 'pending',
        stage: 'queued',
        progress_pct: 5,
      })
      .select('*')
      .single();
    if (jErr) throw new HttpError(500, `สร้างคิวซิงก์ไม่สำเร็จ: ${jErr.message}`);

    return json({ ok: true, connection: conn, job });
  }

  if (action === 'sync-now') {
    const connectionId = String(body.connection_id || '');
    if (!connectionId) throw new HttpError(400, 'กรุณาระบุบัญชี MT5 ที่ต้องการซิงก์');

    const { data: conn } = await db
      .from('mt5_connections')
      .select('id, user_id')
      .eq('id', connectionId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!conn) throw new HttpError(404, 'ไม่พบบัญชี MT5 นี้');

    const { data: hasSecret } = await db
      .from('mt5_connection_secrets')
      .select('connection_id')
      .eq('connection_id', connectionId)
      .maybeSingle();
    if (!hasSecret) {
      throw new HttpError(400, 'ไม่พบรหัส Investor Password ของบัญชีนี้ กรุณาเชื่อมต่อใหม่อีกครั้ง');
    }

    const { data: recent } = await db
      .from('mt5_sync_jobs')
      .select('*')
      .eq('connection_id', connectionId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recent && ['pending', 'running'].includes(recent.status)) {
      return json({ ok: true, job: recent, reused: true });
    }
    if (recent && Date.now() - Date.parse(recent.created_at) < SYNC_COOLDOWN_MS) {
      throw new HttpError(429, 'กรุณารอ 30 วินาทีก่อนกดซิงก์ซ้ำ');
    }

    await db.from('mt5_connections').update({ status: 'pending', status_message: 'เข้าคิวซิงก์ข้อมูลล่าสุด...' }).eq('id', connectionId);
    const { data: job, error: jErr } = await db
      .from('mt5_sync_jobs')
      .insert({
        connection_id: connectionId,
        user_id: user.id,
        status: 'pending',
        stage: 'queued',
        progress_pct: 5,
      })
      .select('*')
      .single();
    if (jErr) throw new HttpError(500, jErr.message);

    return json({ ok: true, job });
  }

  if (action === 'disconnect') {
    const connectionId = String(body.connection_id || '');
    const deleteTrades = Boolean(body.delete_trades);
    if (!connectionId) throw new HttpError(400, 'กรุณาระบุบัญชีที่ต้องการยกเลิก');

    const { data: conn } = await db
      .from('mt5_connections')
      .select('id')
      .eq('id', connectionId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!conn) throw new HttpError(404, 'ไม่พบบัญชีนี้');

    // Immediately wipe encrypted Investor Password first
    await db.from('mt5_connection_secrets').delete().eq('connection_id', connectionId);
    if (deleteTrades) {
      await db.from('journal_trades').delete().eq('connection_id', connectionId).eq('user_id', user.id);
    }
    await db.from('mt5_connections').delete().eq('id', connectionId).eq('user_id', user.id);

    return json({ ok: true, wiped_secret: true, deleted_trades: deleteTrades });
  }

  if (action === 'update-settings') {
    const connectionId = String(body.connection_id || '');
    if (!connectionId) throw new HttpError(400, 'กรุณาระบุบัญชี');

    const patch: Record<string, unknown> = {};
    if (typeof body.account_label === 'string' && body.account_label.trim()) {
      patch.account_label = body.account_label.trim().slice(0, 80);
    }
    if (body.sync_interval_min !== undefined) {
      patch.sync_interval_min = Math.max(5, Math.min(1440, Math.trunc(num(body.sync_interval_min, 15))));
    }
    if (typeof body.share_enabled === 'boolean') patch.share_enabled = body.share_enabled;
    if (typeof body.share_hide_money === 'boolean') patch.share_hide_money = body.share_hide_money;
    if (typeof body.share_hide_lots === 'boolean') patch.share_hide_lots = body.share_hide_lots;
    if (typeof body.share_hide_open === 'boolean') patch.share_hide_open = body.share_hide_open;
    if (typeof body.share_hide_history === 'boolean') patch.share_hide_history = body.share_hide_history;

    const { data, error } = await db
      .from('mt5_connections')
      .update(patch)
      .eq('id', connectionId)
      .eq('user_id', user.id)
      .select('*')
      .single();
    if (error) throw new HttpError(500, error.message);
    return json({ ok: true, connection: data });
  }

  if (action === 'update-trade-meta') {
    const tradeId = Math.trunc(num(body.trade_id));
    if (tradeId <= 0) throw new HttpError(400, 'ไม่พบหมายเลขรายการเทรด');

    const { data: existing } = await db
      .from('journal_trades')
      .select('id, pnl')
      .eq('id', tradeId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!existing) throw new HttpError(404, 'ไม่พบรายการเทรดนี้');

    const riskUsd = body.risk_usd !== undefined ? Math.max(0, num(body.risk_usd)) : undefined;
    const patch: Record<string, unknown> = {};
    if (typeof body.setup_tag === 'string') patch.setup_tag = body.setup_tag.trim().slice(0, 48) || 'General';
    if (typeof body.followed_plan === 'boolean') patch.followed_plan = body.followed_plan;
    if (typeof body.notes === 'string') patch.notes = body.notes.slice(0, 2000);
    if (typeof body.emotion_pre === 'string') patch.emotion_pre = body.emotion_pre.slice(0, 64);
    if (typeof body.emotion_post === 'string') patch.emotion_post = body.emotion_post.slice(0, 64);
    if (typeof body.mistake_tag === 'string') patch.mistake_tag = body.mistake_tag.slice(0, 80);
    if (riskUsd !== undefined) {
      patch.risk_usd = riskUsd;
      patch.r_multiple = riskUsd > 0 ? +(num(existing.pnl) / riskUsd).toFixed(2) : 0;
    }

    const { data, error } = await db
      .from('journal_trades')
      .update(patch)
      .eq('id', tradeId)
      .eq('user_id', user.id)
      .select('*')
      .single();
    if (error) throw new HttpError(500, error.message);
    return json({ ok: true, trade: data });
  }

  throw new HttpError(400, 'ไม่รู้จักคำสั่งที่ส่งมา');
});
